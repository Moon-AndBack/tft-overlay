use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::comps::normalize_comps_payload;
use super::extract::extract_comps_payload;
use super::flight::FlightDoc;
use super::helpers::run_id_to_iso;
use super::tests_common::{approx, fixture_text};
#[test]
fn comps_fixture_matches_contract_shape() {
    let text = fixture_text("comps.txt");
    let doc = FlightDoc::parse(&text);
    let payload = extract_comps_payload(&doc).expect("提取 comps payload");
    let result = normalize_comps_payload(&payload, "global", "PLATINUM+", "72").unwrap();

    let meta = &result["meta"];
    assert_eq!(meta["patch"], json!("19.2"));
    assert_eq!(meta["artifactVersion"], json!("set19-v48"));
    let run_id = meta["runId"].as_str().expect("runId");
    assert_eq!(run_id, "20261216T211106Z");
    assert_eq!(meta["updatedAt"], json!(run_id_to_iso(run_id).unwrap()));
    assert_eq!(meta["region"], json!("global"));
    assert_eq!(meta["tier"], json!("PLATINUM+"));
    assert_eq!(meta["window"], json!("72"));
    assert!(meta["gameCount"].as_i64().unwrap() > 0);
    assert_eq!(meta["newPatchAnalyzing"], json!(false));
    // 补丁筛选选项：active（19.2）在前，archives 按源顺序；active 标记以 metadata.active 的身份为准。
    assert_eq!(
        meta["patches"],
        json!([
            {"patch": "19.2", "version": "set19-v48", "runId": "20261216T211106Z", "active": true},
            {"patch": "19.1c", "version": "set19-v47", "runId": "20261215T173834Z", "active": false},
            {"patch": "19.1b", "version": "set19-v44", "runId": "20261209T021629Z", "active": false}
        ])
    );

    let comps = result["comps"].as_array().unwrap();
    assert_eq!(comps.len(), 46);

    let first = &comps[0];
    assert_eq!(first["id"], json!("c346665542db057e4dda38b7cf2f5843"));
    assert_eq!(first["name"], json!("编舞师 莫德凯撒/梅尔"));
    // tier 完全使用 op.gg 数据：首条 stats.tier=OP（integratedTier 为 S），rank 保留 integratedTier.rank=2
    assert_eq!(first["tier"], json!("OP"));
    assert_eq!(first["rank"], json!(2));
    // stats 内源字段原样透传
    assert_eq!(first["stats"]["tier"], json!("OP"));
    assert_eq!(first["stats"]["count"], json!(7500));
    approx(&first["stats"]["winRate"], 0.1615);
    assert_eq!(first["cost"], json!(89));
    assert_eq!(first["level"], json!(9));
    assert_eq!(first["isReroll"], json!(false));
    assert_eq!(first["difficulty"], json!(3));

    let units = first["units"].as_array().unwrap();
    assert_eq!(units.len(), 9);
    assert_eq!(units[0]["key"], json!("DA_Mordekaiser19"));
    assert_eq!(units[0]["name"], json!("莫德凯撒"));
    assert_eq!(
        units[0]["imageUrl"],
        json!("https://c-tft-api.op.gg/img/set/19/tft-champion/tiles/mordekaiser.jpg")
    );
    assert_eq!(units[0]["cost"], json!(5));
    assert_eq!(units[0]["star"], json!(2));
    assert_eq!(units[0]["role"], json!("carry"));
    assert_eq!(units[0]["isCore"], json!(true));
    assert_eq!(units[0]["priority"], json!(1));
    assert_eq!(units[0]["unlock"], json!(["9独特星级总数的【五杀乐队】。"]));
    assert_eq!(units[1]["key"], json!("DA_Mel19"));
    assert_eq!(units[1]["unlock"], json!([]));
    let first_item = &units[0]["items"][0];
    assert_eq!(first_item["key"], json!("DA_GuinsoosRageblade"));
    assert_eq!(first_item["name"], json!("鬼索的狂暴之刃"));
    assert!(first_item["imageUrl"]
        .as_str()
        .unwrap()
        .starts_with("https://"));
    assert_eq!(units[4]["isCore"], json!(false));
    assert_eq!(units[4]["priority"], Value::Null);
    assert_eq!(units[4]["items"], json!([]));

    // trait 展开 + styleLevels 匹配（非数字样式透传）
    let traits = first["traits"].as_array().unwrap();
    assert_eq!(traits.len(), 8);
    assert_eq!(traits[0]["key"], json!("DA_Arcanist19"));
    assert_eq!(traits[0]["name"], json!("法师"));
    assert_eq!(traits[0]["count"], json!(2));
    assert_eq!(traits[0]["style"], json!("bronze"));
    let pentakill = traits
        .iter()
        .find(|t| t["key"] == json!("DA_Pentakill19"))
        .expect("五杀乐队 trait");
    assert_eq!(pentakill["count"], json!(5));
    // 五杀乐队 styleLevels: min 3=bronze, 5=silver, 7=gold
    assert_eq!(pentakill["style"], json!("silver"));
    assert!(traits
        .iter()
        .all(|t| !t["style"].as_str().unwrap().is_empty()));

    // v1.3：列表 trait 追加 description/levels（仅 count/description，不透传 style 数字）
    for comp in comps {
        for trait_item in comp["traits"].as_array().unwrap() {
            let obj = trait_item.as_object().expect("trait 应为对象");
            assert_eq!(obj.len(), 7, "trait 应只含 7 个契约字段: {trait_item}");
            assert!(
                obj["description"].is_string(),
                "trait.description 应为字符串"
            );
            let levels = obj["levels"].as_array().expect("trait.levels 应为数组");
            for level in levels {
                let level_obj = level.as_object().expect("level 应为对象");
                assert!(level_obj.get("count").is_some_and(Value::is_i64));
                assert!(level_obj.get("description").is_some_and(Value::is_string));
                assert_eq!(level_obj.len(), 2, "level 只含 count/description: {level}");
            }
        }
    }
    let trait_of = |comp: &Value, key: &str| -> Value {
        comp["traits"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["key"] == json!(key))
            .unwrap_or_else(|| panic!("缺少 trait {key}"))
            .clone()
    };

    // 法师：简介 + 3 档，levels 的占位符原样保留
    let arcanist = trait_of(first, "DA_Arcanist19");
    assert_eq!(
        arcanist["description"],
        json!("你的队伍获得法术加成，【法师】获得更多。")
    );
    let arcanist_levels = arcanist["levels"].as_array().unwrap();
    assert_eq!(arcanist_levels.len(), 3);
    assert_eq!(
        arcanist_levels[0],
        json!({"count": 2, "description": "(2)12% %i:scaleAP%，【法师】获得25% %i:scaleAP%"})
    );
    assert_eq!(
        arcanist_levels[2],
        json!({"count": 6, "description": "(6)35% %i:scaleAP%，【法师】获得80% %i:scaleAP%"})
    );

    // 五杀乐队：当前 count=5 -> style silver，当前档位 count=5 的文案
    let list_pentakill = trait_of(first, "DA_Pentakill19");
    assert_eq!(list_pentakill["count"], json!(5));
    assert_eq!(list_pentakill["style"], json!("silver"));
    let pentakill_desc = list_pentakill["description"].as_str().unwrap();
    assert!(
        pentakill_desc.starts_with("【五杀乐队】成员获得物理加成和法术加成。\n\n"),
        "简介保留换行: {pentakill_desc}"
    );
    let pentakill_levels = list_pentakill["levels"].as_array().unwrap();
    assert_eq!(pentakill_levels.len(), 3);
    let pk5 = pentakill_levels
        .iter()
        .find(|l| l["count"] == json!(5))
        .expect("五杀乐队 5 档");
    assert_eq!(
        pk5["description"],
        json!("(5)35% %i:scaleAD%%i:scaleAP%，3个敌人")
    );

    // 盖伦独特羁绊：仅简介，levels 为空
    let garen_unique = trait_of(first, "DA_Garen19_UniqueTrait");
    assert_eq!(garen_unique["style"], json!("unique"));
    assert!(garen_unique["description"]
        .as_str()
        .unwrap()
        .starts_with("合成器浪潮"));
    assert_eq!(garen_unique["levels"], json!([]));

    // R&B：description 为空字符串，但有 2 档 levels
    let rnb = trait_of(first, "DA_RnB19");
    assert_eq!(rnb["description"], json!(""));
    let rnb_levels = rnb["levels"].as_array().unwrap();
    assert_eq!(rnb_levels.len(), 2);
    assert_eq!(rnb_levels[0]["count"], json!(1));
    assert_eq!(rnb_levels[1]["count"], json!(2));
    assert!(rnb_levels[1]["description"]
        .as_str()
        .unwrap()
        .starts_with("(2)你最强大的那个【梅尔】和【芮尔】"));

    // EDM：description 自带（2）文案，levels 为空
    let edm = comps
        .iter()
        .find_map(|comp| {
            comp["traits"]
                .as_array()
                .unwrap()
                .iter()
                .find(|t| t["key"] == json!("DA_EDM19"))
        })
        .expect("列表中应有 EDM 羁绊");
    assert_eq!(edm["count"], json!(2));
    assert_eq!(
        edm["description"],
        json!("(2)【电子舞曲】技能变得更硬核、更强劲、更快速、更有力。")
    );
    assert_eq!(edm["levels"], json!([]));

    // tier 完全使用 op.gg 数据（stats.tier → integratedTier.tier → avgPlacement 兜底），
    // rank 保留 integratedTier.rank；全部单位/装备索引均已展开
    let raw_comps = payload["value"]["comps"]
        .as_array()
        .expect("源 comps 应为数组");
    assert_eq!(raw_comps.len(), comps.len());
    let valid_tiers = ["OP", "S", "A", "B", "C", "D"];
    let normalized_tier = |value: Option<&Value>| {
        value
            .and_then(Value::as_str)
            .map(|s| s.trim().to_ascii_uppercase())
            .filter(|s| valid_tiers.contains(&s.as_str()))
    };
    let mut tier_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut flex_non_empty = 0;
    for (raw, comp) in raw_comps.iter().zip(comps) {
        let tier = comp["tier"].as_str().unwrap().to_string();
        let expected = normalized_tier(raw["stats"].get("tier"))
            .or_else(|| normalized_tier(raw["integratedTier"].get("tier")))
            .unwrap_or_else(|| {
                let avg = raw["stats"]["avgPlacement"].as_f64();
                match avg {
                    Some(v) if v.is_finite() && v <= 3.90 => "OP",
                    Some(v) if v.is_finite() && v <= 4.20 => "S",
                    Some(v) if v.is_finite() && v <= 4.35 => "A",
                    Some(v) if v.is_finite() && v <= 4.50 => "B",
                    Some(v) if v.is_finite() && v <= 4.70 => "C",
                    Some(v) if v.is_finite() => "D",
                    _ => "?",
                }
                .to_string()
            });
        assert_eq!(tier, expected, "tier should prefer op.gg data");
        let expected_rank = raw["integratedTier"]["rank"].as_i64().unwrap_or(0);
        assert_eq!(comp["rank"], json!(expected_rank));
        *tier_counts.entry(tier).or_insert(0) += 1;
        for unit in comp["units"].as_array().unwrap() {
            assert!(!unit["key"].as_str().unwrap().is_empty());
            for item in unit["items"].as_array().unwrap() {
                assert!(!item["key"].as_str().unwrap().is_empty());
                assert!(!item["name"].as_str().unwrap().is_empty());
            }
        }
        let flex = comp["flexUnits"].as_array().unwrap();
        if !flex.is_empty() {
            flex_non_empty += 1;
            assert!(!flex[0]["key"].as_str().unwrap().is_empty());
        }
    }
    // fixture 中每条阵容都带 op.gg 档位，分布与 stats.tier 一致（含 1 条 OP）
    assert!(tier_counts.values().sum::<usize>() == comps.len());
    assert_eq!(tier_counts.get("OP"), Some(&1));
    assert!(tier_counts
        .keys()
        .all(|k| ["OP", "S", "A", "B", "C", "D", "?"].contains(&k.as_str())));
    assert!(flex_non_empty > 0);

    // requirementBadges：46 条全部输出数组；9 条非空（7 augment + 2 emblem），每项白名单 5 字段
    assert!(comps.iter().all(|c| c["requirementBadges"].is_array()));
    let non_empty_badges: Vec<&Value> = comps
        .iter()
        .filter(|c| !c["requirementBadges"].as_array().unwrap().is_empty())
        .collect();
    assert_eq!(non_empty_badges.len(), 9);
    let mut badge_type_counts: BTreeMap<String, usize> = BTreeMap::new();
    for comp in &non_empty_badges {
        for badge in comp["requirementBadges"].as_array().unwrap() {
            let obj = badge.as_object().expect("badge 应为对象");
            assert_eq!(obj.len(), 5, "badge 应只含白名单字段: {badge}");
            for key in ["type", "key", "name", "imageUrl", "description"] {
                assert!(
                    obj.get(key).unwrap().is_string(),
                    "badge.{key} 应为字符串: {badge}"
                );
            }
            assert!(!obj["type"].as_str().unwrap().is_empty());
            assert!(!obj["key"].as_str().unwrap().is_empty());
            assert!(!obj["name"].as_str().unwrap().is_empty());
            *badge_type_counts
                .entry(obj["type"].as_str().unwrap().to_string())
                .or_insert(0) += 1;
        }
    }
    assert_eq!(badge_type_counts.get("augment"), Some(&7));
    assert_eq!(badge_type_counts.get("emblem"), Some(&2));
    assert_eq!(badge_type_counts.len(), 2);

    let sett = comps
        .iter()
        .find(|c| c["id"] == json!("19c43bdfd1320ff6316d916db15712a3"))
        .expect("心之钢 瑟提");
    assert_eq!(sett["name"], json!("心之钢 瑟提"));
    assert_eq!(
        sett["requirementBadges"],
        json!([{
            "type": "augment",
            "key": "DA_Sett19_HeroAugment",
            "name": "爆梗重拳",
            "imageUrl": "https://c-tft-api.op.gg/img/set/19/tft-augment/DA_Sett19_HeroAugment.png",
            "description": "获得1个【瑟提】。你最强大的那个【瑟提】成为一个物理战士。他现在可以出拳处决敌人，并将其揍飞。"
        }])
    );
    let oceansong = comps
        .iter()
        .find(|c| c["id"] == json!("973104c25a5f59ee055fe93a7f7f1d9e"))
        .expect("海之歌 塔莉垭/格雷福斯");
    assert_eq!(oceansong["name"], json!("海之歌 塔莉垭/格雷福斯"));
    assert_eq!(
        oceansong["requirementBadges"],
        json!([{
            "type": "emblem",
            "key": "DA_Oceansong19_Emblem",
            "name": "海之歌纹章",
            "imageUrl": "https://c-tft-api.op.gg/img/set/19/tft-trait/beach-pop.svg",
            "description": "携带者获得【海之歌】羁绊。"
        }])
    );
}
