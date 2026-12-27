use std::collections::HashMap;

use serde_json::{json, Value};

use super::comp_detail_extra::{
    normalize_artifacts, normalize_core_components, normalize_emblems, normalize_item_priority,
    normalize_recommended_augments, normalize_situational_units, normalize_timeline,
    normalize_variants,
};
use super::comps::{
    build_comp, build_comps_meta, collect_style_levels, item_ref_from_object, match_style,
    normalize_requirement_badges, normalize_trait_levels, opgg_tier_rank, parse_style_levels,
    tier_rank_from_stats, CompTables,
};
use super::extract::CompDetailRaw;
use super::helpers::{
    array_slice, bool_field, f64_field, i64_field, i64_field_or, opt_number_field, str_field,
    string_list_field, value_to_strict_i64,
};
// ---------------------------------------------------------------------------
// 3.3 阵容详情与站位
// ---------------------------------------------------------------------------

pub(crate) fn resolve_item_ref(entry: &Value, tables: Option<&CompTables>) -> Option<Value> {
    match entry {
        Value::Object(_) => {
            let key = str_field(entry, "key");
            let name = str_field(entry, "name");
            if key.is_empty() && name.is_empty() {
                return None;
            }
            if name.is_empty() {
                if let Some(full) = tables.and_then(|t| t.items_by_key.get(&key)) {
                    return Some(item_ref_from_object(full));
                }
            }
            Some(item_ref_from_object(entry))
        }
        Value::String(key) => tables
            .and_then(|t| t.items_by_key.get(key))
            .map(|item| item_ref_from_object(item)),
        _ => None,
    }
}

pub(crate) fn normalize_detail_unit(unit: &Value, tables: Option<&CompTables>) -> Option<Value> {
    if !unit.is_object() {
        return None;
    }
    let key = str_field(unit, "key");
    let name = str_field(unit, "name");
    if key.is_empty() && name.is_empty() {
        return None;
    }
    let items: Vec<Value> = array_slice(unit.get("items"))
        .iter()
        .filter_map(|entry| resolve_item_ref(entry, tables))
        .collect();
    Some(json!({
        "key": key,
        "name": name,
        "imageUrl": str_field(unit, "imageUrl"),
        "cost": i64_field_or(unit, "cost", 0),
        "items": items,
        "star": i64_field_or(unit, "star", 1),
        "role": str_field(unit, "role"),
        "isCore": bool_field(unit, "isCore"),
        "priority": opt_number_field(unit, "priority"),
        "unlock": string_list_field(unit, "unlock"),
    }))
}

pub(crate) fn normalize_detail_trait(
    trait_ref: &Value,
    style_levels: &HashMap<String, Vec<(i64, String)>>,
    tables: Option<&CompTables>,
) -> Option<Value> {
    if !trait_ref.is_object() {
        return None;
    }
    let key = str_field(trait_ref, "key");
    let name = str_field(trait_ref, "name");
    if key.is_empty() && name.is_empty() {
        return None;
    }
    let count = i64_field_or(trait_ref, "count", 0);
    let style = match trait_ref.get("styleLevels").and_then(parse_style_levels) {
        Some(levels) if !levels.is_empty() => match_style(&levels, count),
        _ => style_levels
            .get(&key)
            .map(|levels| match_style(levels, count))
            .unwrap_or_default(),
    };
    // v1.3：简介与档位优先取详情 trait 自身；缺失或为空时按 key 从同响应 payload.tables.traits 兜底。
    let (fallback_description, fallback_levels) = tables
        .map(|t| t.trait_effects(&key))
        .unwrap_or_else(|| (String::new(), Vec::new()));
    let own_description = str_field(trait_ref, "description");
    let description = if own_description.trim().is_empty() {
        fallback_description
    } else {
        own_description
    };
    let own_levels = normalize_trait_levels(trait_ref.get("levels"));
    let levels = if own_levels.is_empty() {
        fallback_levels
    } else {
        own_levels
    };
    Some(json!({
        "key": key,
        "name": name,
        "imageUrl": str_field(trait_ref, "imageUrl"),
        "count": count,
        "style": style,
        "description": description,
        "levels": levels,
    }))
}

/// 在同响应 `payload.value.comps` 中查找与详情 comp 匹配的列表条目
/// （按 `id == comp.id` / `deckId`，或 `labDeckId` 匹配）。
pub(crate) fn find_list_comp_entry<'a>(
    payload: &'a Value,
    comp_raw: &Value,
    deck_id: &str,
) -> Option<&'a Value> {
    let list = array_slice(payload.get("value").and_then(|v| v.get("comps")));
    let comp_id = str_field(comp_raw, "id");
    let lab_deck_id = str_field(comp_raw, "labDeckId");
    list.iter().find(|entry| {
        let entry_id = str_field(entry, "id");
        let id_matches = !entry_id.is_empty()
            && ((!comp_id.is_empty() && entry_id == comp_id)
                || (!deck_id.is_empty() && entry_id == deck_id));
        let lab_matches = !lab_deck_id.is_empty() && str_field(entry, "labDeckId") == lab_deck_id;
        id_matches || lab_matches
    })
}

/// 详情档位解析优先级：自身 op.gg（stats.tier → integratedTier）→ 列表同条目 op.gg
/// → 自身 avgPlacement → 列表同条目 avgPlacement → "?"。
pub(crate) fn resolve_detail_tier_rank(comp: &Value, list_comp: Option<&Value>) -> (String, i64) {
    if let Some(own) = opgg_tier_rank(comp) {
        return own;
    }
    if let Some(from_list) = list_comp.and_then(opgg_tier_rank) {
        return from_list;
    }
    let own_avg = tier_rank_from_stats(comp.get("stats"));
    if own_avg.0 != "?" {
        return own_avg;
    }
    list_comp
        .map(|entry| tier_rank_from_stats(entry.get("stats")))
        .unwrap_or(own_avg)
}

/// 详情 comp 不携带 `requirementBadges`，从列表同条目取得原始 badges 作为回退来源。
pub(crate) fn find_list_comp_requirement_badges<'a>(
    payload: &'a Value,
    comp_raw: &Value,
    deck_id: &str,
) -> Option<&'a Value> {
    find_list_comp_entry(payload, comp_raw, deck_id)
        .and_then(|entry| entry.get("requirementBadges"))
}

pub(crate) fn collect_style_levels_from_units(
    comp: &Value,
    map: &mut HashMap<String, Vec<(i64, String)>>,
) {
    for unit in array_slice(comp.get("units")) {
        for trait_ref in array_slice(unit.get("traits")) {
            collect_style_levels(trait_ref, map);
        }
    }
}

pub(crate) fn normalize_comp_from_detail(
    comp: &Value,
    tables: Option<&CompTables>,
    style_levels: &HashMap<String, Vec<(i64, String)>>,
    list_comp: Option<&Value>,
    requirement_badges_fallback: Option<&Value>,
) -> Value {
    let (tier, rank) = resolve_detail_tier_rank(comp, list_comp);
    let units: Vec<Value> = array_slice(comp.get("units"))
        .iter()
        .filter_map(|unit| normalize_detail_unit(unit, tables))
        .collect();
    let flex_units: Vec<Value> = array_slice(comp.get("flexUnits"))
        .iter()
        .filter_map(|unit| normalize_detail_unit(unit, tables))
        .collect();
    let traits: Vec<Value> = array_slice(comp.get("traits"))
        .iter()
        .filter_map(|trait_ref| normalize_detail_trait(trait_ref, style_levels, tables))
        .collect();
    // 详情 comp 自身带 requirementBadges 数组时优先自身，否则用列表同条目的 badges（匹配不到为 []）。
    let requirement_badges = match comp.get("requirementBadges").filter(|v| v.is_array()) {
        Some(own) => normalize_requirement_badges(Some(own)),
        None => normalize_requirement_badges(requirement_badges_fallback),
    };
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

pub(crate) fn empty_positioning() -> Value {
    json!({ "available": false, "columns": 7, "rows": 4, "units": [] })
}

/// 归一化 `guide.positioning`：
/// - 只输出 `cell` 为整数且落在源棋盘范围内的样本；源棋盘尺寸/行序不同则换算到契约固定的 7 列 × 4 行
///   （行优先，row 0 = 前排）；
/// - 无数据、源标记不可用或没有合法样本时返回 `{ available: false, columns: 7, rows: 4, units: [] }`。
pub(crate) fn normalize_positioning(guide: Option<&Value>) -> Value {
    let Some(pos) = guide
        .and_then(|g| g.get("positioning"))
        .filter(|v| v.is_object())
    else {
        return empty_positioning();
    };
    let src_available = pos
        .get("available")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    if !src_available {
        return empty_positioning();
    }
    let src_cols = i64_field(pos, "columns").filter(|c| *c > 0).unwrap_or(7);
    let src_rows = i64_field(pos, "rows").filter(|r| *r > 0).unwrap_or(4);
    let flip_rows = str_field(pos, "displayRowOrder") == "back_to_front";

    // (displayOrder, concentration, 源顺序, 输出对象)
    let mut units: Vec<(i64, f64, usize, Value)> = Vec::new();
    for (source_index, entry) in array_slice(pos.get("units")).iter().enumerate() {
        if !entry.is_object() {
            continue;
        }
        let Some(source_cell) = entry.get("cell").and_then(value_to_strict_i64) else {
            continue;
        };
        if source_cell < 0 || source_cell >= src_cols * src_rows {
            continue;
        }
        let mut row = source_cell / src_cols;
        let col = source_cell % src_cols;
        if flip_rows {
            row = src_rows - 1 - row;
        }
        let out_row = if src_rows == 4 {
            row
        } else {
            ((row * 4) / src_rows).clamp(0, 3)
        };
        let out_col = if src_cols == 7 {
            col
        } else {
            ((col * 7) / src_cols).clamp(0, 6)
        };
        let cell = out_row * 7 + out_col;
        if !(0..28).contains(&cell) {
            continue;
        }
        let unit_obj = entry.get("unit").filter(|v| v.is_object());
        let champion_key = unit_obj.map(|u| str_field(u, "key")).unwrap_or_default();
        let name = unit_obj.map(|u| str_field(u, "name")).unwrap_or_default();
        if champion_key.is_empty() && name.is_empty() {
            continue;
        }
        let cost = unit_obj.map(|u| i64_field_or(u, "cost", 0)).unwrap_or(0);
        let unlock = unit_obj
            .map(|u| string_list_field(u, "unlock"))
            .unwrap_or_default();
        let concentration = f64_field(entry, "concentration");
        let sample_n = i64_field_or(entry, "sampleN", 0);
        let display_order = i64_field(entry, "displayOrder").unwrap_or(i64::MAX);
        units.push((
            display_order,
            concentration,
            source_index,
            json!({
                "championKey": champion_key,
                "name": name,
                "cell": cell,
                "concentration": concentration,
                "sampleN": sample_n,
                "cost": cost,
                "unlock": unlock,
            }),
        ));
    }
    units.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal))
            .then_with(|| a.2.cmp(&b.2))
    });
    let units: Vec<Value> = units.into_iter().map(|(_, _, _, value)| value).collect();
    let available = !units.is_empty();
    json!({ "available": available, "columns": 7, "rows": 4, "units": units })
}

pub(crate) fn normalize_comp_detail(
    raw: CompDetailRaw,
    deck_id: &str,
    region: &str,
    tier: &str,
    window: &str,
) -> Result<Value, String> {
    let data = &raw.initial_data;
    let comp_raw = data
        .get("comp")
        .filter(|v| v.is_object())
        .ok_or_else(|| "阵容详情缺少 comp 数据".to_string())?;
    let payload = raw.payload.as_ref();
    let tables = payload.map(CompTables::from_payload);

    let mut style_levels = tables
        .as_ref()
        .map(|t| t.style_levels.clone())
        .unwrap_or_default();
    collect_style_levels_from_units(comp_raw, &mut style_levels);
    for trait_ref in array_slice(comp_raw.get("traits")) {
        collect_style_levels(trait_ref, &mut style_levels);
    }

    let badges_fallback =
        payload.and_then(|p| find_list_comp_requirement_badges(p, comp_raw, deck_id));
    let list_comp = payload.and_then(|p| find_list_comp_entry(p, comp_raw, deck_id));
    let comp = normalize_comp_from_detail(
        comp_raw,
        tables.as_ref(),
        &style_levels,
        list_comp,
        badges_fallback,
    );
    let guide = data.get("guide");
    let positioning = normalize_positioning(guide);
    let variants = normalize_variants(guide, tables.as_ref());
    let situational_units = normalize_situational_units(guide, tables.as_ref());
    let core_components = normalize_core_components(guide, tables.as_ref());
    let artifacts = normalize_artifacts(guide, tables.as_ref());
    let timeline = normalize_timeline(guide, tables.as_ref());
    let item_priority = normalize_item_priority(guide, tables.as_ref());
    let emblems = normalize_emblems(guide, list_comp, tables.as_ref());
    let recommended_augments = normalize_recommended_augments(guide);

    let generation = data.get("generation").or_else(|| {
        payload
            .and_then(|p| p.get("value"))
            .and_then(|v| v.get("generation"))
    });
    let metadata = payload
        .and_then(|p| p.get("value"))
        .and_then(|v| v.get("metadata"));
    let meta = build_comps_meta(generation, metadata, region, tier, window);

    Ok(json!({
        "comp": comp,
        "positioning": positioning,
        "meta": meta,
        "variants": variants,
        "situationalUnits": situational_units,
        "coreComponents": core_components,
        "artifacts": artifacts,
        "timeline": timeline,
        "itemPriority": item_priority,
        "emblems": emblems,
        "recommendedAugments": recommended_augments,
    }))
}
