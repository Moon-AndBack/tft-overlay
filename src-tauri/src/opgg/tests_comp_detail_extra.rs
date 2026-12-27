use serde_json::json;

use super::cache::read_cache;
use super::comp_detail::normalize_comp_detail;
use super::extract::extract_comp_detail;
use super::flight::FlightDoc;
use super::tests_common::{fixture_text, TempDir};
use super::{MODULE_COMPS, MODULE_COMP_DETAIL};

#[test]
fn comp_detail_fixture_includes_new_fields_with_safe_defaults() {
    let text = fixture_text("comp-detail.txt");
    let doc = FlightDoc::parse(&text);
    let raw = extract_comp_detail(&doc).expect("extract comp detail");
    let result =
        normalize_comp_detail(raw, "c346665542db057e4dda38b7cf2f5843", "global", "PLATINUM+", "72")
            .unwrap();

    assert!(result.get("comp").is_some());
    assert!(result.get("positioning").is_some());
    assert!(result.get("meta").is_some());
    // New fields must exist with safe types even when source lacks some of them.
    assert!(result["variants"].is_array());
    assert!(result["situationalUnits"].is_array());
    assert!(result["coreComponents"].is_array());
    assert!(result["artifacts"].is_array());
    assert!(result["timeline"].is_object());
    assert!(result["timeline"]["levels"].is_array());
    assert!(result["itemPriority"].is_array());
    assert!(result["emblems"].is_array());
    assert_eq!(result["recommendedAugments"]["silver"], json!([]));
    assert_eq!(result["recommendedAugments"]["gold"], json!([]));
    assert_eq!(result["recommendedAugments"]["prismatic"], json!([]));
    // Fixture actually contains variants; ensure normalization picks them up.
    assert!(!result["variants"].as_array().unwrap().is_empty());
    assert_eq!(result["variants"][0]["sourceKind"], json!("final"));
}

#[test]
fn comp_detail_normalizes_new_guide_fields() {
    let raw = super::extract::CompDetailRaw {
        initial_data: json!({
            "comp": {
                "id": "deck-1",
                "name": "测试阵容",
                "stats": {"count": 10},
                "units": [{"key": "U1", "name": "Unit1", "cost": 1, "items": []}],
                "flexUnits": [],
                "traits": []
            },
            "guide": {
                "variants": [{
                    "id": "v1",
                    "sourceKind": "preset",
                    "teamCode": "T1",
                    "share": 0.2,
                    "count": 30,
                    "avgPlacement": 4.1,
                    "role": "fast8",
                    "label": "变体1",
                    "level": 8,
                    "units": [{"key": "U2", "name": "Unit2", "cost": 2, "items": []}],
                    "addedUnits": [{"key": "U3", "name": "Unit3"}],
                    "removedUnits": [{"key": "U4", "name": "Unit4"}]
                }],
                "situationalUnits": [{
                    "unit": {"key": "U5", "name": "Unit5", "cost": 3},
                    "share": 0.1,
                    "count": 5,
                    "avgPlacement": 3.9
                }],
                "coreComponents": [{"item": {"key": "I1", "name": "Sword"}, "copies": 2}],
                "artifacts": [{
                    "item": {"key": "A1", "name": "Artifact"},
                    "unit": {"key": "U1", "name": "Unit1"},
                    "holdRate": 0.3,
                    "count": 12,
                    "avgPlacement": 4.0,
                    "necessity": 1,
                    "delta": -0.2,
                    "deckCount": 100
                }],
                "timeline": {
                    "available": true,
                    "count": 1,
                    "levels": [{
                        "level": 8,
                        "stage": "4-2",
                        "count": 99,
                        "averageRolls": 12.5,
                        "roundWinRate": 0.55,
                        "units": [{
                            "unit": {"key": "U1", "name": "Unit1"},
                            "appearanceRate": 0.8
                        }]
                    }]
                },
                "itemPriority": [{
                    "unit": {"key": "U1", "name": "Unit1"},
                    "priority": 1,
                    "dependency": 0.5,
                    "count": 77,
                    "core": [{"key": "I1", "name": "Sword"}],
                    "important": [],
                    "optional": [],
                    "artifact": [],
                    "radiant": []
                }],
                "conditions": {
                    "emblem": [{
                        "items": [{"key": "E1", "name": "Emblem"}],
                        "share": 0.05,
                        "count": 3,
                        "avgPlacement": 3.8,
                        "delta": -0.1,
                        "wearerStats": {"U1": 1}
                    }]
                },
                "recommendedAugments": {
                    "silver": [{"key": "AS1", "name": "SilverAug", "imageUrl": "s.png"}],
                    "gold": [],
                    "prismatic": [{"key": "AP1", "name": "PrismAug"}]
                }
            }
        }),
        payload: Some(json!({
            "tables": {"champions": [], "items": [], "traits": []},
            "value": {"comps": [], "metadata": {"gameCount": 1}, "generation": {"patch": "19.2"}}
        })),
    };

    let result = normalize_comp_detail(raw, "deck-1", "global", "PLATINUM+", "72").unwrap();
    assert_eq!(result["variants"][0]["id"], json!("v1"));
    assert_eq!(result["variants"][0]["sourceKind"], json!("preset"));
    assert_eq!(result["variants"][0]["units"][0]["key"], json!("U2"));
    assert_eq!(result["variants"][0]["addedUnits"][0]["key"], json!("U3"));
    assert_eq!(result["variants"][0]["removedUnits"][0]["key"], json!("U4"));
    assert_eq!(result["situationalUnits"][0]["unit"]["key"], json!("U5"));
    assert_eq!(result["coreComponents"][0]["item"]["key"], json!("I1"));
    assert_eq!(result["coreComponents"][0]["copies"], json!(2));
    assert_eq!(result["artifacts"][0]["item"]["key"], json!("A1"));
    assert_eq!(result["artifacts"][0]["unit"]["key"], json!("U1"));
    assert_eq!(result["timeline"]["available"], json!(true));
    assert_eq!(result["timeline"]["levels"][0]["level"], json!(8));
    assert_eq!(result["timeline"]["levels"][0]["units"][0]["unit"]["key"], json!("U1"));
    assert_eq!(result["itemPriority"][0]["unit"]["key"], json!("U1"));
    assert_eq!(result["itemPriority"][0]["core"][0]["key"], json!("I1"));
    assert_eq!(result["emblems"][0]["items"][0]["key"], json!("E1"));
    assert_eq!(result["recommendedAugments"]["silver"][0]["key"], json!("AS1"));
    assert_eq!(result["recommendedAugments"]["prismatic"][0]["name"], json!("PrismAug"));
}

#[test]
fn comp_detail_new_fields_tolerate_bad_shapes() {
    let raw = super::extract::CompDetailRaw {
        initial_data: json!({
            "comp": {"id": "deck-2", "name": "坏数据", "units": [], "flexUnits": [], "traits": [], "stats": {}},
            "guide": {
                "variants": [null, "bad", {"id": 1, "units": "nope"}],
                "situationalUnits": [{"unit": "bad"}, {}],
                "coreComponents": [{"item": null, "copies": "x"}],
                "artifacts": [{"item": "bad"}],
                "timeline": {"levels": [null, {"level": "8", "units": [1]}]},
                "itemPriority": [{"unit": {"key": "U1", "name": "U1"}, "core": ["bad", {"key":"I2","name":"N2"}]}],
                "conditions": {"emblem": "bad"},
                "recommendedAugments": "bad"
            }
        }),
        payload: None,
    };
    let result = normalize_comp_detail(raw, "deck-2", "global", "PLATINUM+", "72").unwrap();
    assert!(result["variants"].is_array());
    assert!(result["situationalUnits"].is_array());
    assert!(result["coreComponents"].is_array());
    assert!(result["artifacts"].is_array());
    assert!(result["timeline"]["levels"].is_array());
    assert_eq!(result["itemPriority"][0]["core"][0]["key"], json!("I2"));
    assert_eq!(result["emblems"], json!([]));
    assert_eq!(result["recommendedAugments"], json!({"silver": [], "gold": [], "prismatic": []}));
}

#[tokio::test]
async fn comp_cache_cleanup_removes_stale_entries() {
    let dir = TempDir::new("cache-cleanup");
    let db_path = dir.path.join("tft.db");

    // comps: keep only latest key
    let old_key = "tft:opgg:comps:global:PLATINUM+:72";
    let new_key = "tft:opgg:comps:kr:DIAMOND+:24";
    crate::db::with_connection(&db_path, |conn| {
        crate::db::cache_write_at(conn, MODULE_COMPS, old_key, &json!({"comps":[]}), "2026-01-01T00:00:00Z").unwrap();
        crate::db::cache_write_at(conn, MODULE_COMPS, new_key, &json!({"comps":[]}), "2026-01-01T00:00:00Z").unwrap();
    }).unwrap();
    super::cache::cleanup_module_cache_except(&db_path, MODULE_COMPS, new_key);
    assert!(read_cache(&db_path, MODULE_COMPS, old_key).is_none());
    assert!(read_cache(&db_path, MODULE_COMPS, new_key).is_some());

    // comp detail: remove same deckId old keys, keep other deckIds
    let keep = "tft:opgg:compDetail:global:PLATINUM+:72:deckA";
    let stale_same_deck = "tft:opgg:compDetail:kr:DIAMOND+:24:deckA";
    let other_deck = "tft:opgg:compDetail:global:PLATINUM+:72:deckB";
    crate::db::with_connection(&db_path, |conn| {
        crate::db::cache_write_at(conn, MODULE_COMP_DETAIL, keep, &json!({"comp":{}}), "2026-01-01T00:00:00Z").unwrap();
        crate::db::cache_write_at(conn, MODULE_COMP_DETAIL, stale_same_deck, &json!({"comp":{}}), "2026-01-01T00:00:00Z").unwrap();
        crate::db::cache_write_at(conn, MODULE_COMP_DETAIL, other_deck, &json!({"comp":{}}), "2026-01-01T00:00:00Z").unwrap();
    }).unwrap();
    super::cache::cleanup_comp_detail_cache_except(&db_path, MODULE_COMP_DETAIL, keep, "deckA");
    assert!(read_cache(&db_path, MODULE_COMP_DETAIL, keep).is_some());
    assert!(read_cache(&db_path, MODULE_COMP_DETAIL, stale_same_deck).is_none());
    assert!(read_cache(&db_path, MODULE_COMP_DETAIL, other_deck).is_some());
}


