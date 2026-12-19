use serde_json::{json, Value};

use super::extract::{extract_item_detail, ItemDetailRaw};
use super::flight::FlightDoc;
use super::items::normalize_item_detail;
use super::tests_common::{approx, fixture_text};
#[test]
fn item_detail_fixture_normalizes_item_stats_champions_and_meta() {
    let text = fixture_text("item-detail.txt");
    let doc = FlightDoc::parse(&text);
    let raw = extract_item_detail(&doc).expect("提取装备详情");
    let result =
        normalize_item_detail(&raw, "DA_Artifact_GoldCollector", "global", "DIAMOND+").unwrap();

    assert_eq!(result["itemKey"], json!("DA_Artifact_GoldCollector"));
    assert_eq!(
        result["meta"],
        json!({"version": "19.1c", "region": "global", "tier": "DIAMOND+", "season": 19})
    );

    let item = &result["item"];
    let item_fields = item.as_object().unwrap();
    assert_eq!(item_fields.len(), 8);
    for key in [
        "key",
        "name",
        "imageUrl",
        "description",
        "category",
        "components",
        "effects",
        "statDescription",
    ] {
        assert!(item_fields.contains_key(key), "item 缺少字段 {key}");
    }
    assert_eq!(item["key"], json!("DA_Artifact_GoldCollector"));
    assert_eq!(item["name"], json!("金币收集者"));
    assert!(item["imageUrl"].as_str().unwrap().starts_with("https://"));
    assert_eq!(item["category"], json!("artifact"));
    assert!(!item["description"].as_str().unwrap().is_empty());
    assert!(item["description"]
        .as_str()
        .unwrap()
        .contains("%i:goldCoins%"));
    assert!(item["statDescription"]
        .as_str()
        .unwrap()
        .contains("%i:scaleAD%"));
    // 神器无合成配方 → components 为空数组；effects 原样保留为对象
    assert_eq!(item["components"], json!([]));
    assert_eq!(item_fields["effects"].as_object().unwrap().len(), 4);
    approx(&item["effects"]["ExecuteThreshold"], 0.12);
    approx(&item["effects"]["AttackDamage"], 0.35);
    approx(&item["effects"]["CriticalStrikeChance"], 0.2);
    approx(&item["effects"]["GoldDropChance"], 0.25);

    let stats = &result["stats"];
    assert_eq!(stats.as_object().unwrap().len(), 6);
    assert_eq!(stats["totalCount"], json!(9407));
    assert_eq!(stats["winCount"], json!(1626));
    assert_eq!(stats["top4Count"], json!(5686));
    approx(&stats["avgPlacement"], 3.95);
    approx(&stats["winRate"], 0.1729);
    approx(&stats["top4Rate"], 0.6044);

    let champions = result["champions"].as_array().unwrap();
    assert_eq!(champions.len(), 71);
    let first = &champions[0];
    assert_eq!(first["key"], json!("DA_Jhin19"));
    assert_eq!(first["characterId"], json!("DA_Jhin19"));
    assert_eq!(first["name"], json!("烬"));
    assert_eq!(
        first["imageUrl"],
        json!("https://c-tft-api.op.gg/img/set/19/tft-champion/jhin.webp")
    );
    assert_eq!(first["totalCount"], json!(1253));
    assert_eq!(first["winCount"], json!(245));
    assert_eq!(first["top4Count"], json!(773));
    approx(&first["avgPlacement"], 3.88);
    approx(&first["winRate"], 0.1955);
    approx(&first["top4Rate"], 0.6169);
    let keys: Vec<&str> = champions
        .iter()
        .map(|c| c["key"].as_str().unwrap())
        .collect();
    assert_eq!(
        &keys[..5],
        &[
            "DA_Jhin19",
            "DA_Qiyana19",
            "DA_Jinx19",
            "DA_Vayne19",
            "DA_Draven19"
        ]
    );
    assert_eq!(keys[70], "DA_DrMundo19");
    assert_eq!(champions[70]["name"], json!("蒙多医生"));
    // 保持源顺序（totalCount 非增）且全量 join 元数据：name/imageUrl 非空、六项数值齐全
    for (i, champion) in champions.iter().enumerate() {
        if i > 0 {
            let prev = champions[i - 1]["totalCount"].as_i64().unwrap();
            let cur = champion["totalCount"].as_i64().unwrap();
            assert!(cur <= prev, "源顺序应保持 totalCount 非增: {prev} -> {cur}");
        }
        assert_eq!(champion["key"], champion["characterId"]);
        assert_eq!(champion.as_object().unwrap().len(), 10);
        assert!(
            !champion["name"].as_str().unwrap_or("").is_empty(),
            "name 不应为空: {champion}"
        );
        assert!(champion["imageUrl"]
            .as_str()
            .unwrap_or("")
            .starts_with("https://"));
        for key in ["totalCount", "winCount", "top4Count"] {
            assert!(champion[key].is_i64(), "{key} 应为整数: {}", champion[key]);
        }
        for key in ["avgPlacement", "winRate", "top4Rate"] {
            assert!(
                champion[key].is_number(),
                "{key} 应为数值: {}",
                champion[key]
            );
        }
    }
}
#[test]
fn item_detail_normalization_joins_components_and_handles_defaults() {
    let raw = ItemDetailRaw {
        item: json!({
            "key": "I1",
            "name": "测试成装",
            "imageUrl": "https://img/i1.png",
            "description": "保留原文 %i:scaleAP%",
            "category": "core",
            "compositions": ["I_COMP", "I_MISSING", "I_COMP"],
            "effects": [{"kind": "x"}],
            "statDescription": "10 %i:scaleAP%",
        }),
        stats: json!({"totalCount": "12", "winCount": 3, "top4Count": 7, "avgPlacement": 3.5,
                          "winRate": 0.25, "top4Rate": 0.5}),
        champions: json!([
            {"key": "C1", "characterId": "C1", "totalCount": "12", "winCount": 3, "top4Count": 7,
             "avgPlacement": 3.5, "winRate": 0.25, "top4Rate": 0.5, "extra": "drop"},
            {"characterId": "C_MISSING", "totalCount": 5},
            "bad",
            null,
            {"key": "C_NOMETA", "characterId": "C_NOMETA"}
        ]),
        context: json!({"version": "9.9", "region": "global", "tier": "ALL", "season": 20}),
        meta_champions: json!([
            {"key": "C1", "name": "英雄甲", "imageUrl": "https://img/c1.png", "cost": 4},
            {"key": "C_NOMETA", "name": ""}
        ]),
        meta_items: json!([
            {"key": "I_COMP", "name": "暴风大剑", "imageUrl": "https://img/sword.png", "category": "component"},
            {"key": "I_OTHER", "name": "别的", "imageUrl": "https://img/other.png"}
        ]),
    };
    let result = normalize_item_detail(&raw, "I1", "kr", "DIAMOND+").unwrap();
    assert_eq!(result["itemKey"], json!("I1"));
    assert_eq!(
        result["meta"],
        json!({"version": "9.9", "region": "kr", "tier": "DIAMOND+", "season": 20})
    );
    assert_eq!(result["item"]["description"], json!("保留原文 %i:scaleAP%"));
    assert_eq!(result["item"]["statDescription"], json!("10 %i:scaleAP%"));
    assert_eq!(result["item"]["effects"], json!([{"kind": "x"}]));
    // compositions 顺序与重复保留；找不到的 key 保留 key 且 name/imageUrl 为空
    assert_eq!(
        result["item"]["components"],
        json!([
            {"key": "I_COMP", "name": "暴风大剑", "imageUrl": "https://img/sword.png"},
            {"key": "I_MISSING", "name": "", "imageUrl": ""},
            {"key": "I_COMP", "name": "暴风大剑", "imageUrl": "https://img/sword.png"}
        ])
    );
    assert_eq!(result["stats"]["totalCount"], json!(12));
    assert_eq!(result["stats"]["winCount"], json!(3));
    approx(&result["stats"]["avgPlacement"], 3.5);

    let champions = result["champions"].as_array().unwrap();
    assert_eq!(champions.len(), 3);
    assert_eq!(champions[0]["key"], json!("C1"));
    assert_eq!(champions[0]["characterId"], json!("C1"));
    assert_eq!(champions[0]["name"], json!("英雄甲"));
    assert_eq!(champions[0]["imageUrl"], json!("https://img/c1.png"));
    assert_eq!(champions[0]["totalCount"], json!(12));
    assert!(champions[0].get("extra").is_none());
    // 缺 key / 无元数据的条目：key 为 ""，name/imageUrl 为 ""，数值缺失按 0/0.0
    assert_eq!(champions[1]["key"], json!(""));
    assert_eq!(champions[1]["characterId"], json!("C_MISSING"));
    assert_eq!(champions[1]["name"], json!(""));
    assert_eq!(champions[1]["imageUrl"], json!(""));
    assert_eq!(champions[1]["totalCount"], json!(5));
    assert_eq!(champions[1]["winCount"], json!(0));
    assert_eq!(champions[1]["top4Count"], json!(0));
    approx(&champions[1]["avgPlacement"], 0.0);
    approx(&champions[1]["winRate"], 0.0);
    approx(&champions[1]["top4Rate"], 0.0);
    assert_eq!(champions[2]["name"], json!(""));
    assert_eq!(champions[2]["imageUrl"], json!(""));

    // 缺省字段：compositions 缺失 → []；context 缺失 version/season → null；meta_items 非数组 → []
    let raw_min = ItemDetailRaw {
        item: json!({"key": "I2", "name": "无特效", "effects": null}),
        stats: json!({}),
        champions: json!([]),
        context: json!({}),
        meta_champions: json!([]),
        meta_items: json!(null),
    };
    let minimal = normalize_item_detail(&raw_min, "I2", "global", "ALL").unwrap();
    assert_eq!(minimal["item"]["components"], json!([]));
    assert_eq!(minimal["item"]["effects"], Value::Null);
    assert_eq!(minimal["item"]["description"], json!(""));
    assert_eq!(minimal["item"]["statDescription"], json!(""));
    assert_eq!(minimal["item"]["category"], json!(""));
    assert_eq!(minimal["item"]["imageUrl"], json!(""));
    assert_eq!(minimal["stats"]["totalCount"], json!(0));
    assert_eq!(minimal["stats"]["winCount"], json!(0));
    assert_eq!(minimal["stats"]["top4Count"], json!(0));
    approx(&minimal["stats"]["avgPlacement"], 0.0);
    approx(&minimal["stats"]["winRate"], 0.0);
    approx(&minimal["stats"]["top4Rate"], 0.0);
    assert_eq!(minimal["champions"], json!([]));
    assert_eq!(
        minimal["meta"],
        json!({"version": null, "region": "global", "tier": "ALL", "season": null})
    );

    // effects 缺失 → null
    let raw_no_effects = ItemDetailRaw {
        item: json!({"key": "I3"}),
        ..raw_min
    };
    let no_effects = normalize_item_detail(&raw_no_effects, "I3", "global", "ALL").unwrap();
    assert_eq!(no_effects["item"]["effects"], Value::Null);
}
#[test]
fn item_detail_extraction_requires_ready_status_and_resolves_refs() {
    let flight = r#"0:["$","div",null,{"detail":{"status":"loading","data":{"metadata":{"champions":[],"items":[]}},"item":"$1:item","stats":"$1:stats","champions":[]}}]
1:{"item":{"key":"I1","name":"装备"},"stats":{"totalCount":1}}
"#;
    let doc = FlightDoc::parse(flight);
    let err = extract_item_detail(&doc).unwrap_err();
    assert!(err.contains("status=loading"), "unexpected: {err}");

    // ready：item/stats 为行引用时正确还原，只解析所需子树
    let ready = flight.replace("\"loading\"", "\"ready\"");
    let doc = FlightDoc::parse(&ready);
    let raw = extract_item_detail(&doc).unwrap();
    assert_eq!(raw.item["key"], json!("I1"));
    assert_eq!(raw.stats["totalCount"], json!(1));
    assert_eq!(raw.champions, json!([]));
    assert_eq!(raw.context, Value::Null);
    assert_eq!(raw.meta_champions, json!([]));
    assert_eq!(raw.meta_items, json!([]));
}
