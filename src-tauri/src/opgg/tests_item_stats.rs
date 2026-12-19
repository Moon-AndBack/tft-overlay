use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::extract::{extract_tab_data, is_item_stats_data};
use super::flight::FlightDoc;
use super::items::normalize_item_stats_data;
use super::tests_common::{approx, fixture_text};
#[test]
fn item_stats_fixture_joins_metadata_and_preserves_source_order() {
    let text = fixture_text("item-stats.txt");
    let doc = FlightDoc::parse(&text);
    let data = extract_tab_data(&doc, &is_item_stats_data, "装备统计").expect("提取装备统计数据");
    let result = normalize_item_stats_data(&data, "global", "PLATINUM+").unwrap();

    assert_eq!(result["meta"]["version"], json!("19.1c"));
    assert_eq!(result["meta"]["region"], json!("global"));
    assert_eq!(result["meta"]["tier"], json!("PLATINUM+"));
    assert_eq!(result["meta"]["season"], json!(19));

    let items = result["items"].as_array().unwrap();
    assert_eq!(items.len(), 145);

    let mut categories: BTreeMap<&str, usize> = BTreeMap::new();
    let mut keys = std::collections::HashSet::new();
    for item in items {
        assert!(
            keys.insert(item["key"].as_str().unwrap().to_string()),
            "装备 key 不应重复: {}",
            item["key"]
        );
        assert!(!item["name"].as_str().unwrap().is_empty());
        assert!(item["imageUrl"].as_str().unwrap().starts_with("https://"));
        *categories
            .entry(item["category"].as_str().unwrap())
            .or_insert(0) += 1;
        for key in ["totalCount", "winCount", "top4Count"] {
            assert!(item[key].is_i64(), "{key} 应为整数: {}", item[key]);
        }
        for key in ["avgPlacement", "winRate", "top4Rate"] {
            assert!(item[key].is_number(), "{key} 应为数值: {}", item[key]);
        }
        let champions = item["champions"].as_array().unwrap();
        assert!((4..=5).contains(&champions.len()));
        for champion in champions {
            assert!(champion["key"].is_string());
            assert!(champion["characterId"].is_string());
            for key in [
                "totalCount",
                "winCount",
                "top4Count",
                "avgPlacement",
                "winRate",
                "top4Rate",
            ] {
                assert!(
                    champion.get(key).map(Value::is_number).unwrap_or(false),
                    "champion 缺少数值字段 {key}"
                );
            }
        }
    }
    assert_eq!(categories.get("core"), Some(&39));
    assert_eq!(categories.get("artifact"), Some(&32));
    assert_eq!(categories.get("radiant"), Some(&36));
    assert_eq!(categories.get("emblem"), Some(&22));
    assert_eq!(categories.get("support"), Some(&4));
    assert_eq!(categories.get("component"), Some(&10));
    assert_eq!(categories.get("synergy"), Some(&2));
    assert_eq!(categories.len(), 7);

    // 保持统计源顺序与源数值（含整数 / 小数形态）
    let first = &items[0];
    assert_eq!(first["key"], json!("DA_AdaptiveHelm"));
    assert_eq!(first["name"], json!("适应性头盔"));
    assert_eq!(first["category"], json!("core"));
    assert_eq!(first["totalCount"], json!(553112));
    assert_eq!(first["winCount"], json!(102456));
    assert_eq!(first["top4Count"], json!(346929));
    approx(&first["avgPlacement"], 3.84);
    approx(&first["winRate"], 0.1852);
    approx(&first["top4Rate"], 0.6272);
    let first_champions = first["champions"].as_array().unwrap();
    assert_eq!(first_champions.len(), 5);
    assert_eq!(first_champions[0]["key"], json!("DA_Vladimir19"));
    assert_eq!(first_champions[0]["characterId"], json!("DA_Vladimir19"));
    assert_eq!(first_champions[0]["totalCount"], json!(49093));
    approx(&first_champions[0]["avgPlacement"], 3.71);
}
#[test]
fn item_stats_normalization_handles_join_defaults_and_missing_fields() {
    let data = json!({
        "context": {"version": "9.9", "season": 20},
        "metadata": {
            "items": [
                {"key": "I1", "name": "装备一", "imageUrl": "https://img/i1.png", "category": "core"},
                {"key": "I2", "name": "装备二", "imageUrl": "https://img/i2.png", "category": "artifact"},
                {"key": "I3", "name": "无统计", "imageUrl": "https://img/i3.png", "category": "misc"}
            ]
        },
        "items": [
            {"key": "I2", "totalCount": "12", "winCount": 3, "top4Count": 7, "avgPlacement": 3.5,
             "winRate": 0.25, "top4Rate": 0.5,
             "champions": [
                 {"key": "C1", "characterId": "C1", "totalCount": 12, "winCount": 3, "top4Count": 7,
                  "avgPlacement": 3.5, "winRate": 0.25, "top4Rate": 0.5, "extra": "keep"}
             ]},
            {"key": "I1"},
            {"key": "MISSING", "totalCount": 99},
            {"totalCount": 1},
            "not-an-object"
        ]
    });
    let result = normalize_item_stats_data(&data, "kr", "DIAMOND+").unwrap();
    assert_eq!(
        result["meta"],
        json!({"version": "9.9", "region": "kr", "tier": "DIAMOND+", "season": 20})
    );
    let items = result["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    // 按统计源顺序稳定输出，元数据平铺；无统计的 I3 不输出、缺元数据的 MISSING 跳过
    assert_eq!(items[0]["key"], json!("I2"));
    assert_eq!(items[0]["name"], json!("装备二"));
    assert_eq!(items[0]["imageUrl"], json!("https://img/i2.png"));
    assert_eq!(items[0]["category"], json!("artifact"));
    assert_eq!(items[0]["totalCount"], json!(12));
    assert_eq!(items[0]["winCount"], json!(3));
    approx(&items[0]["avgPlacement"], 3.5);
    // champions 透传（含额外字段与数值形态）
    assert_eq!(items[0]["champions"][0]["extra"], json!("keep"));
    assert_eq!(items[0]["champions"][0]["characterId"], json!("C1"));

    // 统计条目缺失数值 / champions → 计数 0、比率 0.0、champions []
    assert_eq!(items[1]["key"], json!("I1"));
    assert_eq!(items[1]["totalCount"], json!(0));
    assert_eq!(items[1]["winCount"], json!(0));
    assert_eq!(items[1]["top4Count"], json!(0));
    approx(&items[1]["avgPlacement"], 0.0);
    approx(&items[1]["winRate"], 0.0);
    approx(&items[1]["top4Rate"], 0.0);
    assert_eq!(items[1]["champions"], json!([]));

    // champions 非数组 → []；非对象元素被过滤；context 缺字段 → version/season 为 null
    let data2 = json!({
        "context": {},
        "metadata": {"items": [{"key": "I1", "name": "装备一", "imageUrl": "", "category": "core"}]},
        "items": [
            {"key": "I1", "champions": "oops"},
            {"key": "I1", "champions": [{"key": "C1"}, "bad", null]}
        ]
    });
    let result2 = normalize_item_stats_data(&data2, "global", "PLATINUM+").unwrap();
    assert_eq!(result2["meta"]["version"], Value::Null);
    assert_eq!(result2["meta"]["season"], Value::Null);
    let items2 = result2["items"].as_array().unwrap();
    assert_eq!(items2.len(), 2);
    assert_eq!(items2[0]["champions"], json!([]));
    assert_eq!(items2[1]["champions"], json!([{"key": "C1"}]));

    // 缺少 metadata.items / items → Err
    let err = normalize_item_stats_data(
        &json!({"context": {}, "metadata": {}, "items": []}),
        "global",
        "PLATINUM+",
    )
    .unwrap_err();
    assert!(err.contains("metadata.items"), "unexpected: {err}");
    let err = normalize_item_stats_data(
        &json!({"context": {}, "metadata": {"items": []}}),
        "global",
        "PLATINUM+",
    )
    .unwrap_err();
    assert!(err.contains("items"), "unexpected: {err}");
}
