use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::champions::{
    normalize_champion, normalize_champion_detail, normalize_champion_stats,
    normalize_champions_data,
};
use super::extract::{extract_champion_detail, extract_tab_data, is_champions_tab_data};
use super::flight::FlightDoc;
use super::tests_common::{approx, fixture_text};
#[test]
fn champions_fixture_merges_metadata_with_stats() {
    let text = fixture_text("champions.txt");
    let doc = FlightDoc::parse(&text);
    let data = extract_tab_data(&doc, &is_champions_tab_data, "英雄列表").expect("提取英雄数据");
    let result = normalize_champions_data(&data, "global").unwrap();

    assert_eq!(result["meta"]["version"], json!("19.1c"));
    assert_eq!(result["meta"]["patch"], Value::Null);
    assert_eq!(result["meta"]["region"], json!("global"));
    assert_eq!(result["meta"]["updatedAt"], Value::Null);

    let champions = result["champions"].as_array().unwrap();
    assert_eq!(champions.len(), 94);
    let first = &champions[0];
    assert_eq!(first["key"], json!("DA_19_Ahri"));
    assert_eq!(first["name"], json!("阿狸"));
    assert_eq!(first["cost"], json!(4));
    assert_eq!(first["role"], json!("APCaster"));
    assert_eq!(
        first["imageUrl"],
        json!("https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/ahri.jpg")
    );
    let traits = first["traits"].as_array().unwrap();
    assert_eq!(traits.len(), 2);
    assert_eq!(traits[0]["key"], json!("DA_KDA19"));
    assert_eq!(traits[0]["name"], json!("K/DA"));
    assert!(traits[0]["imageUrl"]
        .as_str()
        .unwrap()
        .starts_with("https://"));
    assert_eq!(first["ability"]["name"], json!("让星火坠落"));
    assert!(!first["ability"]["description"].as_str().unwrap().is_empty());
    assert!(first["ability"]["imageUrl"]
        .as_str()
        .unwrap()
        .starts_with("https://"));
    assert!(first["stats"]["totalCount"].as_i64().unwrap() > 0);
    let win_rate = first["stats"]["winRate"].as_f64().unwrap();
    assert!((0.0..=1.0).contains(&win_rate));
    let stat_keys: Vec<&str> = first["stats"]
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    assert_eq!(stat_keys.len(), 6);
    for key in [
        "totalCount",
        "winCount",
        "top4Count",
        "avgPlacement",
        "winRate",
        "top4Rate",
    ] {
        assert!(first["stats"].get(key).is_some(), "缺少 stats.{key}");
    }
    // 该 fixture 中全部 94 个 metadata 英雄都能匹配到表现数据
    assert!(champions
        .iter()
        .all(|c| c["stats"]["totalCount"].as_i64().unwrap() > 0));
    // unlock：每个英雄都有数组字段；阿狸无解锁条件 → []；32 个英雄有解锁条件
    assert_eq!(first["unlock"], json!([]));
    assert!(champions.iter().all(|c| c["unlock"].is_array()));
    let with_unlock = champions
        .iter()
        .filter(|c| !c["unlock"].as_array().unwrap().is_empty())
        .count();
    assert_eq!(with_unlock, 32);
    let alistar = champions
        .iter()
        .find(|c| c["key"] == json!("DA_Alistar19"))
        .expect("DA_Alistar19");
    assert_eq!(
        alistar["unlock"],
        json!(["解锁等级：7", "1件【锁子甲】配备给1个术师或射手弈子。"])
    );
    let mordekaiser = champions
        .iter()
        .find(|c| c["key"] == json!("DA_Mordekaiser19"))
        .expect("DA_Mordekaiser19");
    assert_eq!(
        mordekaiser["unlock"],
        json!(["9独特星级总数的【五杀乐队】。"])
    );
}
#[test]
fn champion_normalization_defaults_and_optional_trait_fields() {
    let meta_champ = json!({
        "key": "DA_X",
        "name": "测试英雄",
        "traits": [
            {"name": "只有名字"},
            {"key": "T1", "name": "有键", "imageUrl": "https://img/t1.svg", "extra": 1}
        ],
        "ability": {},
        "stats": {"hp": 999, "damage": 50}
    });
    let stats = normalize_champion_stats(None);
    assert_eq!(
        stats,
        json!({"totalCount": 0, "winCount": 0, "top4Count": 0, "avgPlacement": 0.0, "winRate": 0.0, "top4Rate": 0.0})
    );
    let champion = normalize_champion(&meta_champ, &stats);
    assert_eq!(champion["key"], json!("DA_X"));
    assert_eq!(champion["cost"], json!(0));
    assert_eq!(champion["imageUrl"], json!(""));
    assert_eq!(champion["role"], json!(""));
    assert_eq!(
        champion["ability"],
        json!({"name": "", "description": "", "imageUrl": ""})
    );
    assert_eq!(champion["unlock"], json!([]));
    // 源 stats 是基础战斗属性，不进入契约 stats；无表现数据时六项全 0
    assert_eq!(champion["stats"], stats);

    let traits = champion["traits"].as_array().unwrap();
    assert_eq!(traits.len(), 2);
    // 缺失 key / imageUrl 时省略字段而不是输出 null
    let first = traits[0].as_object().unwrap();
    assert_eq!(traits[0]["name"], json!("只有名字"));
    assert!(!first.contains_key("key"));
    assert!(!first.contains_key("imageUrl"));
    assert_eq!(traits[1]["key"], json!("T1"));
    assert_eq!(traits[1]["imageUrl"], json!("https://img/t1.svg"));

    // tileImageUrl 缺失时回退 imageUrl
    let fallback = normalize_champion(
        &json!({"key": "DA_Y", "name": "有原图", "imageUrl": "https://img/y.webp", "tileImageUrl": ""}),
        &stats,
    );
    assert_eq!(fallback["imageUrl"], json!("https://img/y.webp"));

    // unlock 归一化：数组元素 trim 后保留原文、跳过空白/非字符串；单个字符串按单元素数组；其他类型 → []
    let with_unlock = normalize_champion(
        &json!({"key": "DA_Z", "name": "有条件", "unlock": ["  条件一  ", 123, "", null, "条件二"]}),
        &stats,
    );
    assert_eq!(with_unlock["unlock"], json!(["条件一", "条件二"]));
    let single_string = normalize_champion(
        &json!({"key": "DA_W", "name": "单条", "unlock": " 单条条件 "}),
        &stats,
    );
    assert_eq!(single_string["unlock"], json!(["单条条件"]));
    let non_array = normalize_champion(
        &json!({"key": "DA_V", "name": "非数组", "unlock": 42}),
        &stats,
    );
    assert_eq!(non_array["unlock"], json!([]));
}
#[test]
fn champion_detail_fixture_resolves_builds_and_single_items() {
    let text = fixture_text("champ-detail.txt");
    let doc = FlightDoc::parse(&text);
    let detail = extract_champion_detail(&doc).expect("提取英雄详情");
    let result = normalize_champion_detail(&detail, "DA_19_Ahri", "global", "PLATINUM+").unwrap();

    assert_eq!(result["meta"]["version"], json!("19.1c"));
    assert_eq!(result["meta"]["patch"], Value::Null);
    assert_eq!(result["meta"]["region"], json!("global"));
    assert_eq!(result["meta"]["updatedAt"], Value::Null);

    assert_eq!(result["champion"]["key"], json!("DA_19_Ahri"));
    assert_eq!(result["champion"]["name"], json!("阿狸"));
    assert_eq!(result["champion"]["unlock"], json!([]));
    assert_eq!(result["champion"]["stats"], result["stats"]);
    assert_eq!(result["stats"]["totalCount"], json!(179785));
    assert_eq!(result["stats"]["winCount"], json!(25759));
    assert_eq!(result["stats"]["top4Count"], json!(94828));
    approx(&result["stats"]["avgPlacement"], 4.35);
    approx(&result["stats"]["winRate"], 0.1433);
    approx(&result["stats"]["top4Rate"], 0.5275);

    let builds = result["builds"].as_array().unwrap();
    assert_eq!(builds.len(), 717);
    let b0 = &builds[0];
    assert_eq!(b0["itemCount"], json!(23683));
    assert_eq!(b0["totalChampionCount"], json!(125756));
    assert_eq!(b0["totalCount"], json!(23683));
    assert_eq!(b0["winCount"], json!(3461));
    assert_eq!(b0["top4Count"], json!(13956));
    approx(&b0["avgPlacement"], 4.05);
    approx(&b0["winRate"], 0.1461);
    approx(&b0["top4Rate"], 0.5893);
    let items = b0["items"].as_array().unwrap();
    let keys: Vec<&str> = items.iter().map(|i| i["key"].as_str().unwrap()).collect();
    assert_eq!(
        keys,
        vec!["DA_JeweledGauntlet", "DA_SpearOfShojin", "DA_StrikersFlail"]
    );
    assert!(!items[0]["name"].as_str().unwrap().is_empty());
    assert!(items[0]["imageUrl"]
        .as_str()
        .unwrap()
        .starts_with("https://"));
    let categories: Vec<&str> = items
        .iter()
        .map(|item| item["category"].as_str().unwrap())
        .collect();
    assert_eq!(categories, vec!["core", "core", "core"]);

    let singles = result["singleItems"].as_array().unwrap();
    assert_eq!(singles.len(), 128);
    assert_eq!(singles[0]["items"].as_array().unwrap().len(), 1);
    assert_eq!(singles[0]["items"][0]["key"], json!("DA_JeweledGauntlet"));
    assert_eq!(singles[0]["items"][0]["category"], json!("core"));
    assert_eq!(singles[0]["itemCount"], json!(113148));

    let mut build_categories: BTreeMap<&str, usize> = BTreeMap::new();
    for build in builds {
        for item in build["items"].as_array().unwrap() {
            assert!(!item["key"].as_str().unwrap().is_empty());
            assert!(!item["name"].as_str().unwrap().is_empty());
            assert!(item["imageUrl"].as_str().unwrap().starts_with("https://"));
            let category = item["category"].as_str().unwrap();
            assert!(!category.is_empty());
            *build_categories.entry(category).or_insert(0) += 1;
        }
    }
    assert_eq!(build_categories.get("core"), Some(&1843));
    assert_eq!(build_categories.get("artifact"), Some(&128));
    assert_eq!(build_categories.get("emblem"), Some(&135));
    assert_eq!(build_categories.get("component"), Some(&43));
    assert_eq!(build_categories.get("support"), Some(&2));
    assert_eq!(build_categories.len(), 5);

    let mut single_categories: BTreeMap<&str, usize> = BTreeMap::new();
    for single in singles {
        let single_items = single["items"].as_array().unwrap();
        assert_eq!(single_items.len(), 1);
        let category = single_items[0]["category"].as_str().unwrap();
        assert!(!category.is_empty());
        *single_categories.entry(category).or_insert(0) += 1;
    }
    assert_eq!(single_categories.get("core"), Some(&39));
    assert_eq!(single_categories.get("emblem"), Some(&20));
    assert_eq!(single_categories.get("artifact"), Some(&26));
    assert_eq!(single_categories.get("radiant"), Some(&31));
    assert_eq!(single_categories.get("component"), Some(&10));
    assert_eq!(single_categories.get("support"), Some(&2));
    assert_eq!(single_categories.len(), 6);
}
#[test]
fn champion_detail_skips_unknown_items_and_defaults_missing_stats() {
    let champion = json!({
        "key": "K1", "name": "英雄", "cost": 2, "imageUrl": "https://img/k1.webp",
        "traits": [], "ability": {"name": "技能", "description": "描述", "imageUrl": "https://img/s.png"}
    });
    let detail = json!({
        "data": {
            "tab": "champion",
            "context": {"version": "1.2"},
            "metadata": {
                "champions": [],
                "items": [{"key": "I1", "name": "装备一", "imageUrl": "https://img/i1.png"}]
            },
            "champions": [],
            "champion": champion,
            "builds": [],
            "recommendations": []
        },
        "champion": champion,
        "builds": [
            {"itemNames": ["I1", "MISSING", "I1"], "itemCount": 3, "totalChampionCount": 9, "totalCount": 3,
             "winCount": 1, "top4Count": 2, "avgPlacement": 3.5, "winRate": 0.1, "top4Rate": 0.5},
            {"itemNames": ["MISSING"]},
            {"itemNames": null, "itemCount": 1}
        ],
        "recommendations": [
            {"itemNames": ["I1"], "winCount": 1},
            {"itemNames": ["I1", "I1"], "winCount": 2},
            {"itemNames": []}
        ]
    });
    let result = normalize_champion_detail(&detail, "K1", "kr", "DIAMOND+").unwrap();
    assert_eq!(result["meta"]["version"], json!("1.2"));
    assert_eq!(result["meta"]["region"], json!("kr"));
    // 无 stats 时六项全 0，且 champion.stats 与顶层 stats 相同
    assert_eq!(
        result["stats"],
        json!({"totalCount": 0, "winCount": 0, "top4Count": 0, "avgPlacement": 0.0, "winRate": 0.0, "top4Rate": 0.0})
    );
    assert_eq!(result["champion"]["stats"], result["stats"]);

    let builds = result["builds"].as_array().unwrap();
    assert_eq!(builds.len(), 3);
    // 解析不到的 key 跳过，重复 key 保留
    let items = builds[0]["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["key"], json!("I1"));
    assert_eq!(items[0]["name"], json!("装备一"));
    // 元数据缺少 category 时输出 ""
    assert_eq!(items[0]["category"], json!(""));
    assert_eq!(items[1]["key"], json!("I1"));
    assert_eq!(builds[1]["items"], json!([]));
    assert_eq!(builds[1]["itemCount"], json!(0));
    assert_eq!(builds[2]["items"], json!([]));
    assert_eq!(builds[2]["itemCount"], json!(1));

    // 单件排行只保留 itemNames 长度为 1 的条目
    let singles = result["singleItems"].as_array().unwrap();
    assert_eq!(singles.len(), 1);
    assert_eq!(singles[0]["winCount"], json!(1));
    assert_eq!(singles[0]["items"].as_array().unwrap().len(), 1);
    assert_eq!(singles[0]["items"][0]["category"], json!(""));

    // 没有 champion 数据 → 未找到
    let empty = json!({"data": {"context": {"version": "1.2"}, "metadata": {"champions": [], "items": []}}});
    let err = normalize_champion_detail(&empty, "NOPE", "global", "PLATINUM+").unwrap_err();
    assert!(err.contains("未找到该英雄"), "unexpected: {err}");
}
