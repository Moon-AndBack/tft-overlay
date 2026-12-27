use serde_json::{json, Value};

use super::comps::{
    normalize_comps_payload, normalize_opgg_tier, normalize_requirement_badges,
    normalize_trait_levels, tier_from_avg_placement, tier_rank_from_comp,
};
use super::tests_common::approx;
#[test]
fn comps_normalization_expands_indexes_and_fills_defaults() {
    let payload = json!({
        "tables": {
            "champions": [
                {"key": "DA_A", "name": "英雄甲", "imageUrl": "https://img/a.jpg", "cost": 3, "unlock": ["条件甲"]},
                {"key": "DA_B", "name": "英雄乙", "imageUrl": "https://img/b.jpg", "cost": 1}
            ],
            "items": [
                {"key": "DA_Item1", "name": "装备一", "imageUrl": "https://img/i1.png"},
                {"key": "DA_Item2", "name": "装备二", "imageUrl": "https://img/i2.png"}
            ],
            "traits": [
                {"key": "DA_TraitUnique", "name": "独特羁绊", "imageUrl": "https://img/t0.svg",
                 "description": "独特羁绊简介（含换行）\n%i:scaleDA%", "levels": [],
                 "styleLevels": [{"min": 1, "style": "unique"}]},
                {"key": "DA_TraitX", "name": "羁绊X", "imageUrl": "https://img/tx.svg",
                 "styleLevels": [{"min": 2, "style": "bronze"}, {"min": 4, "style": "gold"}]},
                {"key": "DA_TraitX", "name": "羁绊X", "imageUrl": "https://img/tx.svg",
                 "description": "羁绊X简介", "levels": [
                     {"count": 2, "description": "(2)效果甲", "style": 2},
                     {"count": 4, "description": "(4)效果乙", "style": 5}
                 ]}
            ]
        },
        "value": {
            "generation": {"artifactVersion": "set19-v48", "runId": "20261216T211106Z", "set": 19, "patch": "19.2"},
            "metadata": {"gameCount": 123456, "newPatchAnalyzing": true},
            "comps": [
                {
                    "id": "comp-1", "name": "阵容一",
                    "integratedTier": {"tier": "S", "rank": 2},
                    "cost": 12, "teamCode": "code",
                    "stats": {"tier": "OP", "score": 4.1, "avgPlacement": 3.9, "winRate": 0.16,
                              "top2Rate": 0.3, "top4Rate": 0.6, "pickRate": 0.01, "count": 7500,
                              "extraField": "keep"},
                    "strategyLevel": 6, "level": 8, "isReroll": true, "difficulty": 2,
                    "units": [
                        {"champion": 0, "items": [0, 1, 0], "star": 3, "isCore": true, "priority": 1, "role": "carry"},
                        {"champion": 1, "items": [], "role": "other"}
                    ],
                    "flexUnits": [{"champion": 1, "items": [1], "star": 2, "role": "cap", "priority": null}],
                    "traits": [
                        {"count": 3, "style": 2, "trait": 2},
                        {"count": 1, "style": 4, "trait": 0},
                        {"count": 5, "style": 999, "trait": 99}
                    ],
                    "requirementBadges": [
                        {"type": " augment ", "key": " DA_Sett19_HeroAugment ", "name": " 爆梗重拳 ",
                         "imageUrl": " https://img/aug.png ", "description": " 获得1个【瑟提】。 ", "extra": "drop"},
                        "bad",
                        {"type": "emblem", "name": "海之歌纹章"},
                        null
                    ]
                },
                {"id": "comp-2", "name": "缺省阵容"},
                {"id": "comp-3", "name": "仅策略等级", "strategyLevel": 7}
            ]
        }
    });

    let result = normalize_comps_payload(&payload, "kr", "DIAMOND+", "24").unwrap();
    assert_eq!(result["meta"]["patch"], json!("19.2"));
    assert_eq!(result["meta"]["artifactVersion"], json!("set19-v48"));
    assert_eq!(result["meta"]["runId"], json!("20261216T211106Z"));
    assert_eq!(
        result["meta"]["updatedAt"],
        json!("2026-12-16T21:11:06.000Z")
    );
    assert_eq!(result["meta"]["region"], json!("kr"));
    assert_eq!(result["meta"]["tier"], json!("DIAMOND+"));
    assert_eq!(result["meta"]["window"], json!("24"));
    assert_eq!(result["meta"]["gameCount"], json!(123456));
    assert_eq!(result["meta"]["newPatchAnalyzing"], json!(true));
    // 源 metadata 没有补丁筛选信息：字段固定输出空数组（前端可安全遍历）。
    assert_eq!(result["meta"]["patches"], json!([]));

    let comps = result["comps"].as_array().unwrap();
    assert_eq!(comps.len(), 3);

    let c1 = &comps[0];
    assert_eq!(c1["id"], json!("comp-1"));
    assert_eq!(c1["name"], json!("阵容一"));
    // tier 完全使用 op.gg 数据：stats.tier=OP 优先（不再看 integratedTier 的 S）；rank 保留 integratedTier.rank=2
    assert_eq!(c1["tier"], json!("OP"));
    assert_eq!(c1["rank"], json!(2));
    // stats 内的源字段（含 tier/score）原样透传
    assert_eq!(c1["stats"]["tier"], json!("OP"));
    assert_eq!(c1["stats"]["extraField"], json!("keep"));
    assert_eq!(c1["stats"]["count"], json!(7500));
    approx(&c1["stats"]["score"], 4.1);
    assert_eq!(c1["cost"], json!(12));
    assert_eq!(c1["level"], json!(8));
    assert_eq!(c1["isReroll"], json!(true));
    assert_eq!(c1["difficulty"], json!(2));
    assert_eq!(c1["teamCode"], json!("code"));

    // requirementBadges：白名单字段 + trim；非对象跳过；缺失字段补 ""
    let badges = c1["requirementBadges"].as_array().unwrap();
    assert_eq!(badges.len(), 2);
    assert_eq!(
        badges[0],
        json!({
            "type": "augment",
            "key": "DA_Sett19_HeroAugment",
            "name": "爆梗重拳",
            "imageUrl": "https://img/aug.png",
            "description": "获得1个【瑟提】。"
        })
    );
    assert_eq!(
        badges[1],
        json!({
            "type": "emblem",
            "key": "",
            "name": "海之歌纹章",
            "imageUrl": "",
            "description": ""
        })
    );

    let units = c1["units"].as_array().unwrap();
    assert_eq!(units.len(), 2);
    assert_eq!(units[0]["key"], json!("DA_A"));
    assert_eq!(units[0]["name"], json!("英雄甲"));
    assert_eq!(units[0]["imageUrl"], json!("https://img/a.jpg"));
    assert_eq!(units[0]["cost"], json!(3));
    assert_eq!(units[0]["star"], json!(3));
    assert_eq!(units[0]["role"], json!("carry"));
    assert_eq!(units[0]["isCore"], json!(true));
    assert_eq!(units[0]["priority"], json!(1));
    assert_eq!(units[0]["unlock"], json!(["条件甲"]));
    let items = units[0]["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[0]["key"], json!("DA_Item1"));
    assert_eq!(items[0]["name"], json!("装备一"));
    assert_eq!(items[0]["imageUrl"], json!("https://img/i1.png"));
    assert_eq!(items[1]["key"], json!("DA_Item2"));
    assert_eq!(items[2]["key"], json!("DA_Item1"));
    // 默认值：star=1, isCore=false, priority=null, role=""
    assert_eq!(units[1]["key"], json!("DA_B"));
    assert_eq!(units[1]["star"], json!(1));
    assert_eq!(units[1]["isCore"], json!(false));
    assert_eq!(units[1]["priority"], Value::Null);
    assert_eq!(units[1]["role"], json!("other"));
    assert_eq!(units[1]["items"], json!([]));
    assert_eq!(units[1]["unlock"], json!([]));

    let flex = c1["flexUnits"].as_array().unwrap();
    assert_eq!(flex.len(), 1);
    assert_eq!(flex[0]["key"], json!("DA_B"));
    assert_eq!(flex[0]["items"][0]["key"], json!("DA_Item2"));
    assert_eq!(flex[0]["priority"], Value::Null);

    // 无内联 styleLevels 的重复 trait 条目按 key 取样式：count=3 -> bronze
    let traits = c1["traits"].as_array().unwrap();
    assert_eq!(traits.len(), 2); // 非法下标被跳过
    assert_eq!(traits[0]["key"], json!("DA_TraitX"));
    assert_eq!(traits[0]["name"], json!("羁绊X"));
    assert_eq!(traits[0]["count"], json!(3));
    assert_eq!(traits[0]["style"], json!("bronze"));
    assert_eq!(traits[1]["key"], json!("DA_TraitUnique"));
    assert_eq!(traits[1]["style"], json!("unique"));
    // v1.3 追加字段：列表 trait 带 description/levels（不透传 style 数字），旧字段保持不变
    assert_eq!(
        traits[0],
        json!({
            "key": "DA_TraitX",
            "name": "羁绊X",
            "imageUrl": "https://img/tx.svg",
            "count": 3,
            "style": "bronze",
            "description": "羁绊X简介",
            "levels": [
                {"count": 2, "description": "(2)效果甲"},
                {"count": 4, "description": "(4)效果乙"}
            ]
        })
    );
    assert_eq!(
        traits[1],
        json!({
            "key": "DA_TraitUnique",
            "name": "独特羁绊",
            "imageUrl": "https://img/t0.svg",
            "count": 1,
            "style": "unique",
            "description": "独特羁绊简介（含换行）\n%i:scaleDA%",
            "levels": []
        })
    );

    // 缺失字段默认值（无 avgPlacement => tier 为 "?"，rank 为 0）
    let c2 = &comps[1];
    assert_eq!(c2["id"], json!("comp-2"));
    assert_eq!(c2["tier"], json!("?"));
    assert_eq!(c2["rank"], json!(0));
    assert_eq!(c2["cost"], json!(0));
    assert_eq!(c2["level"], Value::Null);
    assert_eq!(c2["isReroll"], json!(false));
    assert_eq!(c2["difficulty"], Value::Null);
    assert_eq!(c2["teamCode"], json!(""));
    assert_eq!(c2["units"], json!([]));
    assert_eq!(c2["flexUnits"], json!([]));
    assert_eq!(c2["traits"], json!([]));
    assert_eq!(c2["requirementBadges"], json!([]));
    assert_eq!(c2["stats"]["count"], json!(0));
    for key in [
        "avgPlacement",
        "winRate",
        "top2Rate",
        "top4Rate",
        "pickRate",
        "score",
    ] {
        approx(&c2["stats"][key], 0.0);
    }
    // level 缺失时回退 strategyLevel
    assert_eq!(comps[2]["level"], json!(7));
}
#[test]
fn trait_levels_normalization_handles_missing_non_array_and_dirty_items() {
    assert_eq!(json!(normalize_trait_levels(None)), json!([]));
    assert_eq!(json!(normalize_trait_levels(Some(&Value::Null))), json!([]));
    assert_eq!(
        json!(normalize_trait_levels(Some(&json!("bad")))),
        json!([])
    );
    assert_eq!(json!(normalize_trait_levels(Some(&json!(3)))), json!([]));
    assert_eq!(
        json!(normalize_trait_levels(Some(
            &json!({"count": 2, "description": "x"})
        ))),
        json!([])
    );
    assert_eq!(json!(normalize_trait_levels(Some(&json!([])))), json!([]));

    let raw = json!([
        {"count": 2, "description": " 第一档\n%i:scaleDR% ", "style": 2, "extra": "drop"},
        {"count": 2.5, "description": "非整数 count 只保留描述", "style": 3},
        {"count": "4", "description": "数字字符串按整数保留", "style": 5},
        {"description": "缺 count"},
        {"count": 6, "description": 123, "style": 999},
        {"count": null, "description": null},
        7,
        null,
        "str",
        [],
        {"count": 8, "description": "最后一档"}
    ]);
    assert_eq!(
        json!(normalize_trait_levels(Some(&raw))),
        json!([
            {"count": 2, "description": " 第一档\n%i:scaleDR% "},
            {"description": "非整数 count 只保留描述"},
            {"count": 4, "description": "数字字符串按整数保留"},
            {"description": "缺 count"},
            {"count": 6, "description": ""},
            {"description": ""},
            {"count": 8, "description": "最后一档"}
        ])
    );
}
#[test]
fn requirement_badges_handle_missing_non_array_and_dirty_items() {
    // 缺失 / null / 非数组（字符串、对象）→ []
    assert_eq!(json!(normalize_requirement_badges(None)), json!([]));
    assert_eq!(
        json!(normalize_requirement_badges(Some(&Value::Null))),
        json!([])
    );
    assert_eq!(
        json!(normalize_requirement_badges(Some(&json!("bad")))),
        json!([])
    );
    assert_eq!(
        json!(normalize_requirement_badges(Some(
            &json!({"type": "augment"})
        ))),
        json!([])
    );

    let raw = json!([
        {"type": " augment ", "key": " K1 ", "name": " 名称一 ", "imageUrl": " https://img/1.png ",
         "description": " 描述一 ", "extra": "ignored"},
        123,
        null,
        "str",
        [],
        {"name": "仅有名称"},
        {"type": "emblem", "key": 7, "name": null, "imageUrl": "", "description": "   "}
    ]);
    assert_eq!(
        json!(normalize_requirement_badges(Some(&raw))),
        json!([
            {"type": "augment", "key": "K1", "name": "名称一", "imageUrl": "https://img/1.png", "description": "描述一"},
            {"type": "", "key": "", "name": "仅有名称", "imageUrl": "", "description": ""},
            {"type": "emblem", "key": "", "name": "", "imageUrl": "", "description": ""}
        ])
    );
}

#[test]
fn tier_from_avg_placement_uses_fixed_thresholds() {
    // OP 档：观测 3.72=OP、4.00=S，阈值 3.90 为保守中点。
    assert_eq!(tier_from_avg_placement(Some(3.72)), "OP");
    assert_eq!(tier_from_avg_placement(Some(3.89)), "OP");
    assert_eq!(tier_from_avg_placement(Some(3.90)), "OP");
    assert_eq!(tier_from_avg_placement(Some(3.91)), "S");
    assert_eq!(tier_from_avg_placement(Some(4.00)), "S");
    assert_eq!(tier_from_avg_placement(Some(4.20)), "S");
    assert_eq!(tier_from_avg_placement(Some(4.21)), "A");
    assert_eq!(tier_from_avg_placement(Some(4.35)), "A");
    assert_eq!(tier_from_avg_placement(Some(4.36)), "B");
    assert_eq!(tier_from_avg_placement(Some(4.50)), "B");
    assert_eq!(tier_from_avg_placement(Some(4.51)), "C");
    assert_eq!(tier_from_avg_placement(Some(4.70)), "C");
    assert_eq!(tier_from_avg_placement(Some(4.71)), "D");
    assert_eq!(tier_from_avg_placement(None), "?");
    assert_eq!(tier_from_avg_placement(Some(f64::NAN)), "?");
    assert_eq!(tier_from_avg_placement(Some(f64::INFINITY)), "?");
}

#[test]
fn normalize_opgg_tier_accepts_only_known_tiers() {
    assert_eq!(
        normalize_opgg_tier(Some(&json!("OP"))),
        Some("OP".to_string())
    );
    assert_eq!(
        normalize_opgg_tier(Some(&json!(" op "))),
        Some("OP".to_string())
    );
    assert_eq!(
        normalize_opgg_tier(Some(&json!("s"))),
        Some("S".to_string())
    );
    assert_eq!(
        normalize_opgg_tier(Some(&json!("D"))),
        Some("D".to_string())
    );
    assert_eq!(normalize_opgg_tier(Some(&json!("X"))), None);
    assert_eq!(normalize_opgg_tier(Some(&json!("SS"))), None);
    assert_eq!(normalize_opgg_tier(Some(&json!(""))), None);
    assert_eq!(normalize_opgg_tier(Some(&json!(3))), None);
    assert_eq!(normalize_opgg_tier(Some(&Value::Null)), None);
    assert_eq!(normalize_opgg_tier(None), None);
}

#[test]
fn tier_rank_prefers_opgg_stats_tier_then_integrated_then_avg() {
    // stats.tier 优先于 integratedTier.tier（含大小写/空白规范化）；rank 取 integratedTier.rank
    let comp = json!({
        "stats": {"tier": " op ", "avgPlacement": 4.80},
        "integratedTier": {"tier": "S", "rank": 3}
    });
    assert_eq!(tier_rank_from_comp(&comp), ("OP".to_string(), 3));

    // stats.tier 未知 → 回退 integratedTier.tier
    let comp = json!({
        "stats": {"tier": "X", "avgPlacement": 4.80},
        "integratedTier": {"tier": "a", "rank": 7}
    });
    assert_eq!(tier_rank_from_comp(&comp), ("A".to_string(), 7));

    // 两者都缺失/非法 → 回退 avgPlacement；rank 为 0
    let comp = json!({"stats": {"tier": "unknown", "avgPlacement": 4.40}});
    assert_eq!(tier_rank_from_comp(&comp), ("B".to_string(), 0));

    // 只有 integratedTier，无 rank → rank 0
    let comp = json!({"integratedTier": {"tier": "C"}});
    assert_eq!(tier_rank_from_comp(&comp), ("C".to_string(), 0));

    // 全缺失 → "?" / 0；非字符串 tier 不崩溃
    assert_eq!(tier_rank_from_comp(&json!({})), ("?".to_string(), 0));
    let comp = json!({"stats": {"tier": 7, "avgPlacement": 4.10}});
    assert_eq!(tier_rank_from_comp(&comp), ("S".to_string(), 0));

    // rank 为非数字字符串/非整数数字：能转则用，不能则 0
    let comp = json!({"stats": {"tier": "B"}, "integratedTier": {"tier": "B", "rank": "12"}});
    assert_eq!(tier_rank_from_comp(&comp), ("B".to_string(), 12));
    let comp = json!({"stats": {"tier": "B"}, "integratedTier": {"tier": "B", "rank": "x"}});
    assert_eq!(tier_rank_from_comp(&comp), ("B".to_string(), 0));
}

#[test]
fn detail_tier_rank_prefers_own_opgg_then_list_opgg_then_avg() {
    use super::comp_detail::resolve_detail_tier_rank;

    let list = json!({
        "stats": {"tier": "OP", "avgPlacement": 4.8},
        "integratedTier": {"tier": "S", "rank": 5}
    });
    // 自身 op.gg 档位优先于列表；自身无 integratedTier 时 rank 为 0
    let own = json!({"stats": {"tier": "A", "avgPlacement": 4.9}});
    assert_eq!(
        resolve_detail_tier_rank(&own, Some(&list)),
        ("A".to_string(), 0)
    );
    // 自身无 op.gg → 列表 op.gg 优先于自身 avgPlacement
    let own = json!({"stats": {"avgPlacement": 4.9}});
    assert_eq!(
        resolve_detail_tier_rank(&own, Some(&list)),
        ("OP".to_string(), 5)
    );
    // 自身 stats.tier 未知 → 列表 op.gg
    let own = json!({"stats": {"tier": "?"}});
    assert_eq!(
        resolve_detail_tier_rank(&own, Some(&list)),
        ("OP".to_string(), 5)
    );
    // 都无 op.gg → 自身 avgPlacement 优先于列表
    let own = json!({"stats": {"avgPlacement": 4.40}});
    let list_avg = json!({"stats": {"avgPlacement": 4.8}});
    assert_eq!(
        resolve_detail_tier_rank(&own, Some(&list_avg)),
        ("B".to_string(), 0)
    );
    // 自身无 avgPlacement → 列表 avgPlacement
    let own = json!({"stats": {"count": 1}});
    assert_eq!(
        resolve_detail_tier_rank(&own, Some(&list_avg)),
        ("D".to_string(), 0)
    );
    // 全部缺失 → "?" / 0
    assert_eq!(
        resolve_detail_tier_rank(&json!({}), None),
        ("?".to_string(), 0)
    );
}
