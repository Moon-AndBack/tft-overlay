use serde_json::{json, Value};

use super::comp_detail::{normalize_comp_detail, normalize_positioning};
use super::extract::{
    extract_champion_detail, extract_comp_detail, extract_comps_payload, CompDetailRaw,
};
use super::fetch::is_flight_not_found;
use super::flight::FlightDoc;
use super::tests_common::{approx, fixture_text};
#[test]
fn comp_detail_fixture_normalizes_comp_and_positioning() {
    let text = fixture_text("comp-detail.txt");
    let doc = FlightDoc::parse(&text);
    let raw = extract_comp_detail(&doc).expect("提取阵容详情");
    assert!(
        raw.payload.is_some(),
        "详情响应中应带列表 payload 用于补充 op.gg 档位与排名"
    );
    let deck_id = "c346665542db057e4dda38b7cf2f5843";
    let result = normalize_comp_detail(raw, deck_id, "global", "PLATINUM+", "72").unwrap();

    let comp = &result["comp"];
    assert_eq!(comp["id"], json!(deck_id));
    assert_eq!(comp["name"], json!("编舞师 莫德凯撒/梅尔"));
    // 详情自身 stats.tier=OP（无 integratedTier）：tier 取自身 op.gg 数据，rank 为 0
    assert_eq!(comp["tier"], json!("OP"));
    assert_eq!(comp["rank"], json!(0));
    assert_eq!(comp["stats"]["count"], json!(7548));
    assert_eq!(comp["cost"], json!(89));
    assert_eq!(comp["level"], json!(9));
    assert_eq!(comp["requirementBadges"], json!([]));
    let units = comp["units"].as_array().unwrap();
    assert_eq!(units.len(), 9);
    assert_eq!(units[0]["key"], json!("DA_Mordekaiser19"));
    assert_eq!(units[0]["name"], json!("莫德凯撒"));
    assert_eq!(units[0]["unlock"], json!(["9独特星级总数的【五杀乐队】。"]));
    assert_eq!(units[1]["key"], json!("DA_Mel19"));
    assert_eq!(units[1]["unlock"], json!([]));
    let items = units[0]["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[0]["key"], json!("DA_GuinsoosRageblade"));
    assert_eq!(items[0]["name"], json!("鬼索的狂暴之刃"));
    assert!(items[0]["imageUrl"]
        .as_str()
        .unwrap()
        .starts_with("https://"));

    let traits = comp["traits"].as_array().unwrap();
    assert_eq!(traits.len(), 8);
    assert!(traits
        .iter()
        .all(|t| !t["style"].as_str().unwrap().is_empty()));
    let style_of = |key: &str| {
        traits
            .iter()
            .find(|t| t["key"] == json!(key))
            .unwrap_or_else(|| panic!("缺少 trait {key}"))["style"]
            .clone()
    };
    assert_eq!(style_of("DA_Arcanist19"), json!("bronze"));
    assert_eq!(style_of("DA_Choreographer19"), json!("silver"));
    assert_eq!(style_of("DA_Pentakill19"), json!("silver"));
    assert_eq!(style_of("DA_RnB19"), json!("gold"));
    assert_eq!(style_of("DA_Garen19_UniqueTrait"), json!("unique"));

    // v1.3：详情 8 条 traits 均带 description / levels（按 key 校验，自身数据完整）
    let detail_trait = |key: &str| {
        traits
            .iter()
            .find(|t| t["key"] == json!(key))
            .unwrap_or_else(|| panic!("缺少 trait {key}"))
    };
    let desc_of = |key: &str| {
        detail_trait(key)["description"]
            .as_str()
            .expect("description 应为字符串")
    };
    let levels_of = |key: &str| {
        detail_trait(key)["levels"]
            .as_array()
            .expect("levels 应为数组")
    };
    for t in traits {
        let obj = t.as_object().expect("trait 应为对象");
        assert_eq!(obj.len(), 7, "详情 trait 应只含 7 个契约字段: {t}");
        assert!(obj["description"].is_string());
        assert!(obj["levels"].is_array());
    }
    assert_eq!(
        desc_of("DA_Arcanist19"),
        "你的队伍获得法术加成，【法师】获得更多。"
    );
    assert_eq!(levels_of("DA_Arcanist19").len(), 3);
    assert_eq!(
        levels_of("DA_Arcanist19")[1],
        json!({"count": 4, "description": "(4)18% %i:scaleAP%，【法师】获得50% %i:scaleAP%"})
    );
    assert!(!desc_of("DA_Choreographer19").is_empty());
    assert_eq!(levels_of("DA_Choreographer19").len(), 4);
    assert!(!desc_of("DA_Garen19_UniqueTrait").is_empty());
    assert!(levels_of("DA_Garen19_UniqueTrait").is_empty());
    assert!(!desc_of("DA_Juggernaut19").is_empty());
    assert!(!levels_of("DA_Juggernaut19").is_empty());
    assert!(!desc_of("DA_Nidalee19_UniqueTrait").is_empty());
    assert!(levels_of("DA_Nidalee19_UniqueTrait").is_empty());
    assert!(!desc_of("DA_Pentakill19").is_empty());
    assert_eq!(levels_of("DA_Pentakill19").len(), 3);
    let pk5 = levels_of("DA_Pentakill19")
        .iter()
        .find(|l| l["count"] == json!(5))
        .expect("五杀乐队 5 档");
    assert_eq!(
        pk5["description"],
        json!("(5)35% %i:scaleAD%%i:scaleAP%，3个敌人")
    );
    assert!(!desc_of("DA_Rell19_UniqueTrait").is_empty());
    assert!(levels_of("DA_Rell19_UniqueTrait").is_empty());
    assert_eq!(desc_of("DA_RnB19"), "");
    assert_eq!(levels_of("DA_RnB19").len(), 2);
    let desc_non_empty = traits
        .iter()
        .filter(|t| !t["description"].as_str().unwrap().is_empty())
        .count();
    let levels_non_empty = traits
        .iter()
        .filter(|t| !t["levels"].as_array().unwrap().is_empty())
        .count();
    assert_eq!(desc_non_empty, 7);
    assert_eq!(levels_non_empty, 5);

    let pos = &result["positioning"];
    assert_eq!(pos["available"], json!(true));
    assert_eq!(pos["columns"], json!(7));
    assert_eq!(pos["rows"], json!(4));
    let pos_units = pos["units"].as_array().unwrap();
    assert_eq!(pos_units.len(), 9);
    assert_eq!(pos_units[0]["championKey"], json!("DA_Mordekaiser19"));
    assert_eq!(pos_units[0]["name"], json!("莫德凯撒"));
    assert_eq!(pos_units[0]["cell"], json!(20));
    assert_eq!(pos_units[0]["sampleN"], json!(1639));
    approx(&pos_units[0]["concentration"], 0.2989627821842587);
    assert_eq!(pos_units[0]["cost"], json!(5));
    assert_eq!(
        pos_units[0]["unlock"],
        json!(["9独特星级总数的【五杀乐队】。"])
    );
    assert_eq!(pos_units[1]["championKey"], json!("DA_Yorick19"));
    assert_eq!(pos_units[1]["cell"], json!(3));
    assert_eq!(pos_units[1]["cost"], json!(4));
    assert_eq!(pos_units[1]["unlock"], json!([]));
    assert_eq!(pos_units[2]["championKey"], json!("DA_Viego19"));
    assert_eq!(pos_units[2]["cell"], json!(2));
    for unit in pos_units {
        let cell = unit["cell"].as_i64().unwrap();
        assert!((0..28).contains(&cell));
        assert!(unit["concentration"].is_number());
        assert!(unit["sampleN"].is_i64());
        assert!(unit["cost"].is_i64());
        assert!(unit["unlock"].is_array());
    }

    let meta = &result["meta"];
    assert_eq!(meta["patch"], json!("19.2"));
    assert_eq!(meta["artifactVersion"], json!("set19-v48"));
    assert_eq!(meta["runId"], json!("20261216T211106Z"));
    assert_eq!(meta["updatedAt"], json!("2026-12-16T21:11:06.000Z"));
    assert_eq!(meta["region"], json!("global"));
    assert_eq!(meta["tier"], json!("PLATINUM+"));
    assert_eq!(meta["window"], json!("72"));
    assert_eq!(meta["gameCount"], json!(724039));
}
#[test]
fn comp_detail_merges_requirement_badges_from_list_entry() {
    let badges = json!([
        {"type": " augment ", "key": " DA_Sett19_HeroAugment ", "name": " 爆梗重拳 ",
         "imageUrl": " https://img/aug.png ", "description": " 获得1个【瑟提】。 ", "extra": "drop"},
        "bad",
        {"type": "emblem", "name": "海之歌纹章"}
    ]);
    let make_raw = |detail_comp: Value, list: Value| CompDetailRaw {
        initial_data: json!({"comp": detail_comp, "guide": {}}),
        payload: Some(json!({
            "tables": {"champions": [], "items": [], "traits": []},
            "value": {
                "comps": list,
                "generation": {"patch": "19.2", "artifactVersion": "set19-v48", "runId": "20261216T211106Z"},
                "metadata": {"gameCount": 100}
            }
        })),
    };
    let detail_comp = json!({
        "id": "detail-comp",
        "name": "合成详情",
        "stats": {"count": 10},
        "units": [],
        "flexUnits": [],
        "traits": []
    });

    // 详情 comp 无 requirementBadges → 按 id 匹配列表条目，合并并归一化；
    // 列表条目无 op.gg 档位（仅 avgPlacement）时按平均名次回退计算 tier，rank 为 0。
    let raw = make_raw(
        detail_comp.clone(),
        json!([
            {"id": "other", "stats": {"avgPlacement": 4.8},
             "requirementBadges": [{"type": "augment", "name": "别的"}]},
            {"id": "detail-comp", "stats": {"avgPlacement": 4.40},
             "requirementBadges": badges}
        ]),
    );
    let result = normalize_comp_detail(raw, "detail-comp", "global", "PLATINUM+", "72").unwrap();
    let comp = &result["comp"];
    assert_eq!(comp["tier"], json!("B")); // 4.40 => B
    assert_eq!(comp["rank"], json!(0));
    assert_eq!(
        comp["requirementBadges"],
        json!([
            {
                "type": "augment",
                "key": "DA_Sett19_HeroAugment",
                "name": "爆梗重拳",
                "imageUrl": "https://img/aug.png",
                "description": "获得1个【瑟提】。"
            },
            {"type": "emblem", "key": "", "name": "海之歌纹章", "imageUrl": "", "description": ""}
        ])
    );

    // 按传参 deckId 匹配（列表 id 即 deckId）且详情 comp 无 id 时同样合并
    let mut no_id_comp = detail_comp.clone();
    no_id_comp.as_object_mut().unwrap().remove("id");
    let raw = make_raw(
        no_id_comp,
        json!([{"id": "deck-key-9", "stats": {"avgPlacement": 4.10}, "requirementBadges": badges}]),
    );
    let result = normalize_comp_detail(raw, "deck-key-9", "global", "PLATINUM+", "72").unwrap();
    assert_eq!(result["comp"]["tier"], json!("S")); // 4.10 => S
    assert_eq!(result["comp"]["rank"], json!(0));
    assert_eq!(
        result["comp"]["requirementBadges"][0]["name"],
        json!("爆梗重拳")
    );

    // 匹配不到 → []；无 avgPlacement => tier 为 "?"，rank 为 0
    let raw = make_raw(
        detail_comp.clone(),
        json!([{"id": "other", "stats": {"avgPlacement": 4.8},
                    "requirementBadges": [{"type": "augment", "name": "别的"}]}]),
    );
    let result = normalize_comp_detail(raw, "detail-comp", "global", "PLATINUM+", "72").unwrap();
    assert_eq!(result["comp"]["tier"], json!("?"));
    assert_eq!(result["comp"]["rank"], json!(0));
    assert_eq!(result["comp"]["requirementBadges"], json!([]));

    let mut own_comp = detail_comp.clone();
    own_comp["requirementBadges"] = json!([
        {"type": "emblem", "key": "OWN", "name": "自身纹章", "imageUrl": "", "description": "自身描述"}
    ]);
    let raw = make_raw(
        own_comp,
        json!([{"id": "detail-comp", "stats": {"avgPlacement": 4.60},
                    "requirementBadges": badges}]),
    );
    let result = normalize_comp_detail(raw, "detail-comp", "global", "PLATINUM+", "72").unwrap();
    assert_eq!(
        result["comp"]["requirementBadges"],
        json!([{"type": "emblem", "key": "OWN", "name": "自身纹章", "imageUrl": "", "description": "自身描述"}])
    );

    // 按 labDeckId 匹配
    let mut lab_comp = detail_comp.clone();
    lab_comp["id"] = json!("unmatched-id");
    lab_comp["labDeckId"] = json!("lab-9");
    let raw = make_raw(
        lab_comp,
        json!([{"id": "list-xyz", "labDeckId": "lab-9", "stats": {"avgPlacement": 4.55},
                    "requirementBadges": [{"type": "emblem", "name": "实验室纹章"}]}]),
    );
    let result = normalize_comp_detail(raw, "detail-comp", "global", "PLATINUM+", "72").unwrap();
    assert_eq!(result["comp"]["tier"], json!("C")); // 4.55 => C
    assert_eq!(result["comp"]["rank"], json!(0));
    assert_eq!(
        result["comp"]["requirementBadges"][0]["name"],
        json!("实验室纹章")
    );
}
#[test]
fn comp_detail_trait_effects_prefer_own_and_fallback_to_tables() {
    let raw = CompDetailRaw {
        initial_data: json!({
            "comp": {
                "id": "detail-effects",
                "name": "羁绊效果合成详情",
                "stats": {"count": 10},
                "units": [],
                "flexUnits": [],
                "traits": [
                    {"key": "DA_Fallback", "name": "兜底羁绊", "count": 2},
                    {"key": "DA_Own", "name": "自身优先", "count": 2,
                     "description": "自身简介", "levels": [{"count": 2, "description": "自身档位"}]},
                    {"key": "DA_EmptyOwn", "name": "空自身", "count": 2,
                     "description": "", "levels": []},
                    {"key": "DA_Partial", "name": "部分自身", "count": 2,
                     "description": "自身简介", "levels": []},
                    {"key": "DA_NoLevel", "name": "仅简介", "count": 2},
                    {"key": "DA_Missing", "name": "无兜底", "count": 1, "description": null, "levels": null}
                ]
            },
            "guide": {}
        }),
        payload: Some(json!({
            "tables": {
                "champions": [],
                "items": [],
                "traits": [
                    {"key": "DA_Fallback", "name": "兜底羁绊", "description": "", "levels": "bad",
                     "styleLevels": [{"min": 2, "style": "bronze"}, {"min": 4, "style": "gold"}]},
                    {"key": "DA_Fallback", "name": "兜底羁绊", "description": "表简介\n%i:scaleDR%",
                     "levels": [{"count": 2, "description": "(2)表档位", "style": 2},
                                {"count": 4, "description": "(4)表档位", "style": 5}]},
                    {"key": "DA_Own", "name": "自身优先", "description": "表简介",
                     "levels": [{"count": 2, "description": "表档位"}]},
                    {"key": "DA_EmptyOwn", "name": "空自身", "description": "表空兜底",
                     "levels": [{"count": 2, "description": "表空档位"}]},
                    {"key": "DA_Partial", "name": "部分自身", "description": "表简介",
                     "levels": [{"count": 2, "description": "表档位"}]},
                    {"key": "DA_NoLevel", "name": "仅简介", "description": "只有简介", "levels": []}
                ]
            },
            "value": {
                "comps": [],
                "generation": {"patch": "19.2", "artifactVersion": "set19-v48", "runId": "20261216T211106Z"},
                "metadata": {"gameCount": 100}
            }
        })),
    };
    let result = normalize_comp_detail(raw, "detail-effects", "global", "PLATINUM+", "72").unwrap();
    let traits = result["comp"]["traits"].as_array().unwrap();
    let by_key = |key: &str| {
        traits
            .iter()
            .find(|t| t["key"] == json!(key))
            .unwrap_or_else(|| panic!("缺少 trait {key}"))
    };

    // 自身缺失：description/levels 均按 key 从 tables.traits 兜底（跳过首个空条目，取后续非空条目）
    assert_eq!(by_key("DA_Fallback")["style"], json!("bronze"));
    assert_eq!(
        by_key("DA_Fallback")["description"],
        json!("表简介\n%i:scaleDR%")
    );
    assert_eq!(
        by_key("DA_Fallback")["levels"],
        json!([
            {"count": 2, "description": "(2)表档位"},
            {"count": 4, "description": "(4)表档位"}
        ])
    );

    // 自身简介与档位均非空：优先自身，不用表
    assert_eq!(by_key("DA_Own")["description"], json!("自身简介"));
    assert_eq!(
        by_key("DA_Own")["levels"],
        json!([{"count": 2, "description": "自身档位"}])
    );

    // 自身为空串/空数组：整体回退到表
    assert_eq!(by_key("DA_EmptyOwn")["description"], json!("表空兜底"));
    assert_eq!(
        by_key("DA_EmptyOwn")["levels"],
        json!([{"count": 2, "description": "表空档位"}])
    );

    // 逐字段兜底：自身简介保留，空 levels 用表档位补
    assert_eq!(by_key("DA_Partial")["description"], json!("自身简介"));
    assert_eq!(
        by_key("DA_Partial")["levels"],
        json!([{"count": 2, "description": "表档位"}])
    );

    // 表中仅有简介：levels 保持 []
    assert_eq!(by_key("DA_NoLevel")["description"], json!("只有简介"));
    assert_eq!(by_key("DA_NoLevel")["levels"], json!([]));

    // 表中无同 key：缺省 "" / []
    assert_eq!(by_key("DA_Missing")["description"], json!(""));
    assert_eq!(by_key("DA_Missing")["levels"], json!([]));
}
#[test]
fn positioning_handles_missing_invalid_and_alternative_grids() {
    assert_eq!(
        normalize_positioning(None),
        json!({"available": false, "columns": 7, "rows": 4, "units": []})
    );

    // available=true 但全部样本非法 → 不可用、units=[]
    let invalid = json!({
        "positioning": {
            "available": true, "columns": 7, "rows": 4,
            "units": [
                {"unit": {"key": "K1", "name": "N1"}, "cell": -1, "concentration": 0.5, "sampleN": 1},
                {"unit": {"key": "K2", "name": "N2"}, "cell": 28, "concentration": 0.5, "sampleN": 1},
                {"unit": {"key": "K3", "name": "N3"}, "cell": 2.5, "concentration": 0.5, "sampleN": 1},
                {"unit": {"key": "K4", "name": "N4"}, "cell": null, "concentration": 0.5, "sampleN": 1}
            ]
        }
    });
    assert_eq!(
        normalize_positioning(Some(&invalid)),
        json!({"available": false, "columns": 7, "rows": 4, "units": []})
    );

    // 源标记不可用 → 即使带样本也不可用
    let unavailable = json!({
        "positioning": {
            "available": false, "columns": 7, "rows": 4,
            "units": [{"unit": {"key": "K1", "name": "N1"}, "cell": 3, "concentration": 0.5, "sampleN": 1}]
        }
    });
    assert_eq!(
        normalize_positioning(Some(&unavailable)),
        json!({"available": false, "columns": 7, "rows": 4, "units": []})
    );

    // 源棋盘 8 列 × 4 行且 back_to_front：换算到 7×4 行优先（row 0 = 前排）并按 displayOrder 排序
    let alternative = json!({
        "positioning": {
            "available": true, "columns": 8, "rows": 4, "displayRowOrder": "back_to_front",
            "units": [
                {"unit": {"key": "K1", "name": "N1"}, "cell": 0, "concentration": 0.5, "sampleN": 10, "displayOrder": 2},
                {"unit": {"key": "K2", "name": "N2", "cost": 3, "unlock": ["条件二"]}, "cell": 9, "concentration": 0.7, "sampleN": 5, "displayOrder": 1}
            ]
        }
    });
    let normalized = normalize_positioning(Some(&alternative));
    assert_eq!(normalized["available"], json!(true));
    let units = normalized["units"].as_array().unwrap();
    assert_eq!(units.len(), 2);
    // cell 0（row0,col0）翻转为 row3 → 21；cell 9（row1,col1）翻转为 row2 → 14
    assert_eq!(units[0]["championKey"], json!("K2"));
    assert_eq!(units[0]["cell"], json!(14));
    assert_eq!(units[0]["cost"], json!(3));
    assert_eq!(units[0]["unlock"], json!(["条件二"]));
    assert_eq!(units[1]["championKey"], json!("K1"));
    assert_eq!(units[1]["cell"], json!(21));
    assert_eq!(units[1]["cost"], json!(0));
    assert_eq!(units[1]["unlock"], json!([]));
}
#[test]
fn negative_fixtures_are_detected_as_not_found() {
    let bad_comp = fixture_text("bad-comp.txt");
    assert!(is_flight_not_found(&bad_comp));
    let doc = FlightDoc::parse(&bad_comp);
    assert!(extract_comp_detail(&doc).is_err());
    assert!(extract_comps_payload(&doc).is_err());

    let bad_champ = fixture_text("bad-champ.txt");
    assert!(is_flight_not_found(&bad_champ));
    let doc = FlightDoc::parse(&bad_champ);
    assert!(extract_champion_detail(&doc).is_err());
}
