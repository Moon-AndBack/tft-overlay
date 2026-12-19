use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::augments::{normalize_augments_data, op_tier_rank};
use super::extract::{extract_tab_data, is_augments_tab_data, is_items_guide_data};
use super::flight::FlightDoc;
use super::items::normalize_items_guide_data;
use super::tests_common::fixture_text;
#[test]
fn augments_fixture_filters_merges_and_sorts() {
    let text = fixture_text("augments.txt");
    let doc = FlightDoc::parse(&text);
    let data = extract_tab_data(&doc, &is_augments_tab_data, "强化符文").expect("提取强化符文数据");
    let result = normalize_augments_data(&data).unwrap();

    assert_eq!(result["meta"]["version"], json!("19.1c"));
    assert_eq!(result["meta"]["patch"], Value::Null);
    assert_eq!(result["meta"]["updatedAt"], Value::Null);

    let augments = result["augments"].as_array().unwrap();
    assert_eq!(augments.len(), 333);
    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    let mut last_rank = 0u8;
    let mut seen = std::collections::HashSet::new();
    for augment in augments {
        let op_tier = augment["opTier"].as_str().unwrap();
        let rank = op_tier_rank(op_tier).expect("合法 opTier");
        assert!(rank >= last_rank, "opTier 应按 OP>S>A>B>C 排序");
        last_rank = rank;
        *counts.entry(op_tier).or_insert(0) += 1;
        let rarity = augment["rarity"].as_str().unwrap();
        assert!(["silver", "gold", "prismatic"].contains(&rarity));
        assert!(!augment["key"].as_str().unwrap().is_empty());
        assert!(!augment["name"].as_str().unwrap().is_empty());
        assert!(augment["imageUrl"]
            .as_str()
            .unwrap()
            .starts_with("https://"));
        assert!(seen.insert(augment["key"].as_str().unwrap().to_string()));
    }
    assert_eq!(counts.get("OP"), Some(&17));
    assert_eq!(counts.get("S"), Some(&36));
    assert_eq!(counts.get("A"), Some(&160));
    assert_eq!(counts.get("B"), Some(&88));
    assert_eq!(counts.get("C"), Some(&32));

    assert_eq!(augments[0]["key"], json!("DA_ThatsThatEspresso"));
    assert_eq!(augments[0]["opTier"], json!("OP"));
    assert_eq!(augments[0]["rarity"], json!("gold"));
    assert!(augments.iter().any(|a| a["key"] == json!("DA_18_FOURcing")));
    // 排行里有、metadata 里没有的 key 不输出
    assert!(!augments.iter().any(|a| a["key"] == json!("DA_StrangeDuet")));
}
#[test]
fn augments_filter_invalid_op_tier_and_preserve_source_order_within_tier() {
    let data = json!({
        "context": {"version": "9.9"},
        "metadata": {
            "augments": [
                {"key": "A", "name": "甲", "description": "dA", "imageUrl": "https://img/a.jpg", "tier": "silver"},
                {"key": "B", "name": "乙", "description": "dB", "imageUrl": "https://img/b.jpg", "tier": "gold"},
                {"key": "C", "name": "丙", "description": "dC", "imageUrl": "https://img/c.jpg", "tier": "prismatic"},
                {"key": "D", "name": "丁", "description": "dD", "tier": "gold"},
                {"key": "E", "name": "戊", "description": "dE", "imageUrl": "https://img/e.jpg", "tier": "silver"},
                {"key": "F", "name": "己", "description": "dF", "imageUrl": "https://img/f.jpg", "tier": "gold"}
            ]
        },
        "augments": [
            {"key": "B", "opTier": "B"},
            {"key": "A", "opTier": "OP"},
            {"key": "C", "opTier": "X"},
            {"key": "D"},
            {"key": "E", "opTier": "OP"},
            {"key": "ZZZ", "opTier": "OP"},
            {"key": "F", "opTier": "S"}
        ]
    });
    let result = normalize_augments_data(&data).unwrap();
    assert_eq!(result["meta"]["version"], json!("9.9"));
    let augments = result["augments"].as_array().unwrap();
    let keys: Vec<&str> = augments
        .iter()
        .map(|a| a["key"].as_str().unwrap())
        .collect();
    // OP 档保持源顺序 A、E；随后 S: F；随后 B: B；非法 opTier / 缺失 opTier / metadata 缺失的 key 均被过滤
    assert_eq!(keys, vec!["A", "E", "F", "B"]);
    assert_eq!(augments[0]["rarity"], json!("silver"));
    assert_eq!(augments[0]["description"], json!("dA"));
    assert_eq!(augments[1]["rarity"], json!("silver"));
    assert_eq!(augments[2]["opTier"], json!("S"));
    assert_eq!(augments[3]["opTier"], json!("B"));
}
#[test]
fn items_guide_fixture_resolves_components_and_preserves_duplicates() {
    let text = fixture_text("items.txt");
    let doc = FlightDoc::parse(&text);
    let data = extract_tab_data(&doc, &is_items_guide_data, "装备图鉴").expect("提取装备图鉴数据");
    let result = normalize_items_guide_data(&data).unwrap();

    assert_eq!(result["meta"]["version"], json!("19.2"));
    assert_eq!(result["meta"]["patch"], Value::Null);
    assert_eq!(result["meta"]["updatedAt"], Value::Null);

    let items = result["items"].as_array().unwrap();
    assert_eq!(items.len(), 175);
    let components = result["components"].as_array().unwrap();
    assert_eq!(components.len(), 10);
    assert!(components
        .iter()
        .all(|c| c["category"] == json!("component")));
    assert!(components
        .iter()
        .any(|c| c["key"] == json!("DA_Component_BFSword")));

    let item_keys: std::collections::HashSet<&str> =
        items.iter().map(|i| i["key"].as_str().unwrap()).collect();
    assert_eq!(items[0]["key"], json!("DA_AdaptiveHelm"));
    let adaptive_components = items[0]["components"].as_array().unwrap();
    let comp_keys: Vec<&str> = adaptive_components
        .iter()
        .map(|c| c["key"].as_str().unwrap())
        .collect();
    assert_eq!(
        comp_keys,
        vec![
            "DA_Component_TearOfTheGoddess",
            "DA_Component_NegatronCloak"
        ]
    );
    for component in adaptive_components {
        assert!(!component["name"].as_str().unwrap().is_empty());
        assert!(component["imageUrl"]
            .as_str()
            .unwrap()
            .starts_with("https://"));
    }

    // 需要两把暴风大剑 → 保留重复项
    let blue_buff = items
        .iter()
        .find(|i| i["key"] == json!("DA_BlueBuff"))
        .expect("DA_BlueBuff");
    let bb_components = blue_buff["components"].as_array().unwrap();
    assert_eq!(bb_components.len(), 2);
    assert_eq!(
        bb_components[0]["key"],
        json!("DA_Component_TearOfTheGoddess")
    );
    assert_eq!(
        bb_components[1]["key"],
        json!("DA_Component_TearOfTheGoddess")
    );
    assert_eq!(bb_components[0]["name"], bb_components[1]["name"]);

    for item in items {
        assert!(item["key"].is_string());
        assert!(item["name"].is_string());
        assert!(item["imageUrl"].is_string());
        assert!(item["description"].is_string());
        assert!(item["category"].is_string());
        assert!(item["isUncraftable"].is_boolean());
        for component in item["components"].as_array().unwrap() {
            let key = component["key"].as_str().unwrap();
            assert!(item_keys.contains(key), "component {key} 应在 items 中");
        }
    }
}
#[test]
fn items_guide_skips_unknown_components_and_handles_missing_fields() {
    let data = json!({
        "items": [
            {"key": "A", "name": "基础一", "imageUrl": "https://img/a.png", "category": "component", "isUncraftable": false},
            {"key": "B", "name": "基础二", "imageUrl": "https://img/b.png", "category": "component"},
            {"key": "C", "name": "成装", "imageUrl": "https://img/c.png", "description": "desc", "category": "core",
             "compositions": ["A", "MISSING", "A"], "isUncraftable": true},
            {"key": "D", "name": "无合成", "category": "misc"}
        ]
    });
    let result = normalize_items_guide_data(&data).unwrap();
    assert_eq!(result["meta"]["version"], Value::Null);
    let items = result["items"].as_array().unwrap();
    assert_eq!(items.len(), 4);
    let components = result["components"].as_array().unwrap();
    assert_eq!(components.len(), 2);
    assert_eq!(components[0]["key"], json!("A"));
    assert_eq!(components[1]["key"], json!("B"));

    let c = &items[2];
    let keys: Vec<&str> = c["components"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x["key"].as_str().unwrap())
        .collect();
    assert_eq!(keys, vec!["A", "A"]);
    assert_eq!(c["components"][0]["name"], json!("基础一"));
    assert_eq!(c["isUncraftable"], json!(true));

    let d = &items[3];
    assert_eq!(d["components"], json!([]));
    assert_eq!(d["isUncraftable"], json!(false));
    assert_eq!(d["description"], json!(""));
    assert_eq!(d["imageUrl"], json!(""));
}
