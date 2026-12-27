use std::collections::HashMap;

use serde_json::{json, Map, Value};

use super::helpers::{
    array_slice, bool_field, i64_field, i64_field_or, non_empty_str, opt_number_field,
    run_id_to_iso, str_field, string_list_field, value_to_f64, value_to_i64, value_to_strict_i64,
};
use super::patches::normalize_patch_options;
// ---------------------------------------------------------------------------
// 3.2 阵容列表
// ---------------------------------------------------------------------------

pub(crate) fn item_ref_from_object(item: &Value) -> Value {
    json!({
        "key": str_field(item, "key"),
        "name": str_field(item, "name"),
        "imageUrl": str_field(item, "imageUrl"),
    })
}

pub(crate) fn parse_style_levels(value: &Value) -> Option<Vec<(i64, String)>> {
    let entries = value.as_array()?;
    let mut levels = Vec::with_capacity(entries.len());
    for entry in entries {
        let Some(min) = i64_field(entry, "min") else {
            continue;
        };
        let style = str_field(entry, "style");
        if style.is_empty() {
            continue;
        }
        levels.push((min, style));
    }
    Some(levels)
}

/// 源 `trait.styleLevels` 按 `count` 匹配：取满足 `min <= count` 的最大 `min` 对应的样式名；匹配不到返回 ""。
pub(crate) fn match_style(levels: &[(i64, String)], count: i64) -> String {
    levels
        .iter()
        .filter(|(min, _)| *min <= count)
        .max_by_key(|(min, _)| *min)
        .map(|(_, style)| style.clone())
        .unwrap_or_default()
}

pub(crate) fn collect_style_levels(entry: &Value, map: &mut HashMap<String, Vec<(i64, String)>>) {
    let Some(key) = entry
        .get("key")
        .and_then(Value::as_str)
        .filter(|k| !k.is_empty())
    else {
        return;
    };
    if map.contains_key(key) {
        return;
    }
    if let Some(levels) = entry.get("styleLevels").and_then(parse_style_levels) {
        if !levels.is_empty() {
            map.insert(key.to_string(), levels);
        }
    }
}

/// 从 `payload.tables` 建立的索引表与样式表（**必须用 `tables`，不能用 `value.champions/traits`**）。
pub(crate) struct CompTables<'a> {
    pub(crate) champions: &'a [Value],
    pub(crate) items: &'a [Value],
    pub(crate) traits: &'a [Value],
    pub(crate) style_levels: HashMap<String, Vec<(i64, String)>>,
    pub(crate) items_by_key: HashMap<String, &'a Value>,
}

impl<'a> CompTables<'a> {
    pub(crate) fn from_payload(payload: &'a Value) -> Self {
        let tables = payload.get("tables");
        let champions = array_slice(tables.and_then(|t| t.get("champions")));
        let items = array_slice(tables.and_then(|t| t.get("items")));
        let traits = array_slice(tables.and_then(|t| t.get("traits")));

        // 同一 trait 在 tables.traits 中可能出现多次：部分条目带内联 styleLevels，其余通过 RSC 引用复用 levels。
        // 这里按 key 汇总所有带 styleLevels 数组的条目，供没有内联 styleLevels 的条目按 key 取用。
        let mut style_levels = HashMap::new();
        for entry in traits {
            collect_style_levels(entry, &mut style_levels);
        }
        if let Some(value_traits) = payload.get("value").and_then(|v| v.get("traits")) {
            for entry in array_slice(Some(value_traits)) {
                collect_style_levels(entry, &mut style_levels);
            }
        }

        let items_by_key = items
            .iter()
            .filter_map(|item| {
                item.get("key")
                    .and_then(Value::as_str)
                    .filter(|k| !k.is_empty())
                    .map(|k| (k.to_string(), item))
            })
            .collect();

        Self {
            champions,
            items,
            traits,
            style_levels,
            items_by_key,
        }
    }

    pub(crate) fn style_for(&self, key: &str, count: i64, own_levels: Option<&Value>) -> String {
        if let Some(levels) = own_levels.and_then(parse_style_levels) {
            if !levels.is_empty() {
                return match_style(&levels, count);
            }
        }
        self.style_levels
            .get(key)
            .map(|levels| match_style(levels, count))
            .unwrap_or_default()
    }

    /// 按 key 从 `tables.traits` 汇总简介与档位（v1.3，详情自身缺失/为空时兜底）：
    /// 简介取首个非空字符串，档位取首个归一化后非空的 levels；找不到返回 `("", [])`。
    pub(crate) fn trait_effects(&self, key: &str) -> (String, Vec<Value>) {
        if key.is_empty() {
            return (String::new(), Vec::new());
        }
        let mut description = String::new();
        let mut levels = Vec::new();
        for entry in self.traits {
            if str_field(entry, "key") != key {
                continue;
            }
            if description.trim().is_empty() {
                let candidate = str_field(entry, "description");
                if !candidate.trim().is_empty() {
                    description = candidate;
                }
            }
            if levels.is_empty() {
                levels = normalize_trait_levels(entry.get("levels"));
            }
        }
        (description, levels)
    }
}

pub(crate) fn normalize_list_unit(unit: &Value, tables: &CompTables) -> Option<Value> {
    if !unit.is_object() {
        return None;
    }
    let champion_index = unit.get("champion").and_then(value_to_i64)?;
    let champion = usize::try_from(champion_index)
        .ok()
        .and_then(|idx| tables.champions.get(idx))?;
    let items: Vec<Value> = array_slice(unit.get("items"))
        .iter()
        .filter_map(value_to_i64)
        .filter_map(|idx| usize::try_from(idx).ok())
        .filter_map(|idx| tables.items.get(idx))
        .map(item_ref_from_object)
        .collect();
    Some(json!({
        "key": str_field(champion, "key"),
        "name": str_field(champion, "name"),
        "imageUrl": str_field(champion, "imageUrl"),
        "cost": i64_field_or(champion, "cost", 0),
        "items": items,
        "star": i64_field_or(unit, "star", 1),
        "role": str_field(unit, "role"),
        "isCore": bool_field(unit, "isCore"),
        "priority": opt_number_field(unit, "priority"),
        "unlock": string_list_field(champion, "unlock"),
    }))
}

/// 归一化羁绊档位 `levels`（v1.3）：仅保留数组中的对象项，保持源顺序，输出
/// `{count?, description}`：
/// - `count` 仅在严格整数时保留（小数/缺失/非数值不输出该字段，不四舍五入）；
/// - `description` 缺失或非字符串补 `""`，字符串原样保留换行与 `%i:xxx%` 占位符；
/// - 不透传源 `style` 数字；缺失/null/非数组/空数组返回 `[]`。
pub(crate) fn normalize_trait_levels(value: Option<&Value>) -> Vec<Value> {
    let Some(items) = value.and_then(Value::as_array) else {
        return Vec::new();
    };
    items
        .iter()
        .filter(|item| item.is_object())
        .map(|item| {
            let description = item
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or("");
            let mut obj = Map::new();
            if let Some(count) = item.get("count").and_then(value_to_strict_i64) {
                obj.insert("count".to_string(), json!(count));
            }
            obj.insert("description".to_string(), json!(description));
            Value::Object(obj)
        })
        .collect()
}

pub(crate) fn normalize_list_trait(trait_ref: &Value, tables: &CompTables) -> Option<Value> {
    if !trait_ref.is_object() {
        return None;
    }
    let index = trait_ref.get("trait").and_then(value_to_i64)?;
    let trait_entry = usize::try_from(index)
        .ok()
        .and_then(|idx| tables.traits.get(idx))?;
    let count = i64_field_or(trait_ref, "count", 0);
    let key = str_field(trait_entry, "key");
    let style = tables.style_for(&key, count, trait_entry.get("styleLevels"));
    Some(json!({
        "key": key,
        "name": str_field(trait_entry, "name"),
        "imageUrl": str_field(trait_entry, "imageUrl"),
        "count": count,
        "style": style,
        "description": str_field(trait_entry, "description"),
        "levels": normalize_trait_levels(trait_entry.get("levels")),
    }))
}

/// 透传 op.gg 原始 `stats` 的其余字段，并补齐契约要求的 7 个必需数值字段。
pub(crate) fn normalize_comp_stats(stats: Option<&Value>) -> Value {
    let mut map = stats
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for key in [
        "avgPlacement",
        "winRate",
        "top2Rate",
        "top4Rate",
        "pickRate",
        "count",
        "score",
    ] {
        if map.get(key).and_then(value_to_f64).is_none() {
            let default = if key == "count" { json!(0) } else { json!(0.0) };
            map.insert(key.to_string(), default);
        }
    }
    Value::Object(map)
}

/// Tier 阈值（avgPlacement 上限，越低越好）：OP 是 S 之上的最高档。
/// 3.90 取浏览器实测 3.72=OP、4.00=S 的保守中点；常量集中于此便于后续调整。
const TIER_OP_MAX_AVG: f64 = 3.90;
const TIER_S_MAX_AVG: f64 = 4.20;
const TIER_A_MAX_AVG: f64 = 4.35;
const TIER_B_MAX_AVG: f64 = 4.50;
const TIER_C_MAX_AVG: f64 = 4.70;

/// 按平均名次计算阵容等级（仅使用 avgPlacement，不使用 op.gg integratedTier）。
/// 阈值：<=3.90 OP, <=4.20 S, <=4.35 A, <=4.50 B, <=4.70 C, >4.70 D；缺失/非有限 avgPlacement => "?"。
pub(crate) fn tier_from_avg_placement(avg_placement: Option<f64>) -> String {
    let Some(avg) = avg_placement.filter(|v| v.is_finite()) else {
        return "?".to_string();
    };
    if avg <= TIER_OP_MAX_AVG {
        "OP".to_string()
    } else if avg <= TIER_S_MAX_AVG {
        "S".to_string()
    } else if avg <= TIER_A_MAX_AVG {
        "A".to_string()
    } else if avg <= TIER_B_MAX_AVG {
        "B".to_string()
    } else if avg <= TIER_C_MAX_AVG {
        "C".to_string()
    } else {
        "D".to_string()
    }
}

/// 从 stats.avgPlacement 计算阵容 tier/rank（rank 固定为 0）：仅作为 op.gg 未提供档位时的兜底。
pub(crate) fn tier_rank_from_stats(stats: Option<&Value>) -> (String, i64) {
    let avg = stats
        .and_then(|s| s.get("avgPlacement"))
        .and_then(value_to_f64);
    (tier_from_avg_placement(avg), 0)
}

/// op.gg 阵容档位的合法取值（大写），与前端 TierKey / TIER_ORDER 一致。
const OPGG_TIERS: [&str; 6] = ["OP", "S", "A", "B", "C", "D"];

/// 规范化 op.gg 档位字符串：trim + ASCII 大写，仅接受 OP/S/A/B/C/D；
/// 缺失、空串、非字符串或未知取值返回 None。
pub(crate) fn normalize_opgg_tier(value: Option<&Value>) -> Option<String> {
    let upper = value?.as_str()?.trim().to_ascii_uppercase();
    OPGG_TIERS.contains(&upper.as_str()).then_some(upper)
}

/// 取 op.gg 自带的阵容档位与排名：优先 `stats.tier`，未知/缺失再回退 `integratedTier.tier`；
/// `rank` 保留 `integratedTier.rank`（数字，缺失为非数字时为 0；前端不展示 rank）。
/// 两个 tier 来源都不可用时返回 None，交由 avgPlacement 计算兜底。
pub(crate) fn opgg_tier_rank(comp: &Value) -> Option<(String, i64)> {
    let stats = comp.get("stats");
    let tier = normalize_opgg_tier(stats.and_then(|s| s.get("tier")))
        .or_else(|| normalize_opgg_tier(comp.get("integratedTier").and_then(|t| t.get("tier"))))?;
    let rank = comp
        .get("integratedTier")
        .and_then(|t| t.get("rank"))
        .and_then(value_to_i64)
        .unwrap_or(0);
    Some((tier, rank))
}

/// 阵容 tier/rank：完全使用 op.gg 返回的数据（`stats.tier` → `integratedTier.tier/rank`）；
/// 仅当 op.gg 未提供可用档位时，才回退到 avgPlacement 阈值计算（保证不崩溃）。
pub(crate) fn tier_rank_from_comp(comp: &Value) -> (String, i64) {
    opgg_tier_rank(comp).unwrap_or_else(|| tier_rank_from_stats(comp.get("stats")))
}

/// 归一化 `requirementBadges`（v1.2）：仅保留对象项，白名单输出
/// `{type, key, name, imageUrl, description}`；字符串字段 trim 后保留原文，缺失/非字符串补 `""`；
/// 缺失/null/非数组返回 `[]`；保持源顺序。
pub(crate) fn normalize_requirement_badges(value: Option<&Value>) -> Vec<Value> {
    let Some(items) = value.and_then(Value::as_array) else {
        return Vec::new();
    };
    items
        .iter()
        .filter(|item| item.is_object())
        .map(|item| {
            let field = |key: &str| {
                item.get(key)
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim()
                    .to_string()
            };
            json!({
                "type": field("type"),
                "key": field("key"),
                "name": field("name"),
                "imageUrl": field("imageUrl"),
                "description": field("description"),
            })
        })
        .collect()
}

pub(crate) fn build_comp(
    comp: &Value,
    tier: String,
    rank: i64,
    units: Vec<Value>,
    flex_units: Vec<Value>,
    traits: Vec<Value>,
    requirement_badges: Vec<Value>,
) -> Value {
    json!({
        "id": str_field(comp, "id"),
        "name": str_field(comp, "name"),
        "tier": tier,
        "rank": rank,
        "stats": normalize_comp_stats(comp.get("stats")),
        "cost": i64_field_or(comp, "cost", 0),
        "level": i64_field(comp, "level").or_else(|| i64_field(comp, "strategyLevel")),
        "isReroll": bool_field(comp, "isReroll"),
        "difficulty": opt_number_field(comp, "difficulty"),
        "teamCode": str_field(comp, "teamCode"),
        "units": units,
        "flexUnits": flex_units,
        "traits": traits,
        "requirementBadges": requirement_badges,
    })
}

pub(crate) fn normalize_comp_from_list(comp: &Value, tables: &CompTables) -> Value {
    let (tier, rank) = tier_rank_from_comp(comp);
    let units: Vec<Value> = array_slice(comp.get("units"))
        .iter()
        .filter_map(|unit| normalize_list_unit(unit, tables))
        .collect();
    let flex_units: Vec<Value> = array_slice(comp.get("flexUnits"))
        .iter()
        .filter_map(|unit| normalize_list_unit(unit, tables))
        .collect();
    let traits: Vec<Value> = array_slice(comp.get("traits"))
        .iter()
        .filter_map(|trait_ref| normalize_list_trait(trait_ref, tables))
        .collect();
    let requirement_badges = normalize_requirement_badges(comp.get("requirementBadges"));
    build_comp(
        comp,
        tier,
        rank,
        units,
        flex_units,
        traits,
        requirement_badges,
    )
}

pub(crate) fn build_comps_meta(
    generation: Option<&Value>,
    metadata: Option<&Value>,
    region: &str,
    tier: &str,
    window: &str,
) -> Value {
    let patch = generation.and_then(|g| non_empty_str(g, "patch"));
    let artifact_version = generation.and_then(|g| non_empty_str(g, "artifactVersion"));
    let run_id = generation.and_then(|g| non_empty_str(g, "runId"));
    let updated_at = run_id.as_deref().and_then(run_id_to_iso);
    let game_count = metadata
        .and_then(|m| m.get("gameCount"))
        .and_then(value_to_i64);
    let new_patch_analyzing = metadata
        .and_then(|m| m.get("newPatchAnalyzing"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    json!({
        "patch": patch,
        "artifactVersion": artifact_version,
        "runId": run_id,
        "updatedAt": updated_at,
        "region": region,
        "tier": tier,
        "window": window,
        "gameCount": game_count,
        "newPatchAnalyzing": new_patch_analyzing,
        "patches": normalize_patch_options(metadata),
    })
}

pub(crate) fn normalize_comps_payload(
    payload: &Value,
    region: &str,
    tier: &str,
    window: &str,
) -> Result<Value, String> {
    let value = payload
        .get("value")
        .filter(|v| v.is_object())
        .ok_or_else(|| "阵容数据缺少 value 字段".to_string())?;
    let comps_raw = value
        .get("comps")
        .and_then(Value::as_array)
        .ok_or_else(|| "阵容数据缺少 comps 列表".to_string())?;
    let tables = CompTables::from_payload(payload);
    let comps: Vec<Value> = comps_raw
        .iter()
        .filter(|comp| comp.is_object())
        .map(|comp| normalize_comp_from_list(comp, &tables))
        .collect();
    let meta = build_comps_meta(
        value.get("generation"),
        value.get("metadata"),
        region,
        tier,
        window,
    );
    Ok(json!({ "comps": comps, "meta": meta }))
}
