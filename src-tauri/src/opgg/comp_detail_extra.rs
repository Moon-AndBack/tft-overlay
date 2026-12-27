use serde_json::{json, Map, Value};

use super::comp_detail::{normalize_detail_unit, resolve_item_ref};
use super::comps::CompTables;
use super::helpers::{array_slice, i64_field_or, opt_number_field, str_field};

fn normalize_unit_like(value: &Value, tables: Option<&CompTables>) -> Option<Value> {
    if !value.is_object() {
        return None;
    }
    if let Some(unit) = normalize_detail_unit(value, tables) {
        return Some(unit);
    }
    for key in ["unit", "champion"] {
        if let Some(inner) = value.get(key).filter(|v| v.is_object()) {
            if let Some(unit) = normalize_detail_unit(inner, tables) {
                return Some(unit);
            }
        }
    }
    None
}

fn normalize_unit_list(value: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    array_slice(value)
        .iter()
        .filter_map(|entry| normalize_unit_like(entry, tables))
        .collect()
}

fn normalize_item_pick(entry: &Value, tables: Option<&CompTables>) -> Option<Value> {
    if let Some(item) = resolve_item_ref(entry, tables) {
        return Some(item);
    }
    if let Some(inner) = entry.get("item") {
        return resolve_item_ref(inner, tables);
    }
    None
}

fn normalize_item_pick_list(value: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    array_slice(value)
        .iter()
        .filter_map(|entry| normalize_item_pick(entry, tables))
        .collect()
}

fn pick_object<'a>(entry: &'a Value, key: &str) -> Option<&'a Value> {
    entry.get(key).filter(|v| v.is_object())
}

pub(crate) fn normalize_variants(guide: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    let Some(guide) = guide else { return Vec::new(); };
    array_slice(guide.get("variants"))
        .iter()
        .filter(|entry| entry.is_object())
        .map(|entry| {
            let id = str_field(entry, "id");
            let id = if id.is_empty() { str_field(entry, "variantId") } else { id };
            let id = if id.is_empty() { str_field(entry, "key") } else { id };
            let units = normalize_unit_list(entry.get("units"), tables);
            let added_units = normalize_unit_list(entry.get("addedUnits"), tables);
            let removed_units = normalize_unit_list(entry.get("removedUnits"), tables);
            let mut obj = Map::new();
            obj.insert("id".to_string(), json!(id));
            obj.insert("sourceKind".to_string(), json!(str_field(entry, "sourceKind")));
            obj.insert("teamCode".to_string(), json!(str_field(entry, "teamCode")));
            obj.insert("units".to_string(), json!(units));
            obj.insert("share".to_string(), opt_number_field(entry, "share"));
            obj.insert("count".to_string(), opt_number_field(entry, "count"));
            obj.insert("avgPlacement".to_string(), opt_number_field(entry, "avgPlacement"));
            obj.insert("role".to_string(), json!(str_field(entry, "role")));
            obj.insert("label".to_string(), json!(str_field(entry, "label")));
            obj.insert("level".to_string(), opt_number_field(entry, "level"));
            obj.insert("addedUnits".to_string(), json!(added_units));
            obj.insert("removedUnits".to_string(), json!(removed_units));
            if let Some(v) = entry.get("stage") {
                if v.is_string() || v.is_number() {
                    obj.insert("stage".to_string(), v.clone());
                }
            }
            Value::Object(obj)
        })
        .collect()
}

pub(crate) fn normalize_situational_units(guide: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    let Some(guide) = guide else { return Vec::new(); };
    array_slice(guide.get("situationalUnits"))
        .iter()
        .filter(|entry| entry.is_object())
        .filter_map(|entry| {
            let unit = pick_object(entry, "unit")
                .and_then(|u| normalize_detail_unit(u, tables))
                .or_else(|| normalize_unit_like(entry, tables))?;
            Some(json!({
                "unit": unit,
                "share": opt_number_field(entry, "share"),
                "count": opt_number_field(entry, "count"),
                "avgPlacement": opt_number_field(entry, "avgPlacement"),
            }))
        })
        .collect()
}

pub(crate) fn normalize_core_components(guide: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    let Some(guide) = guide else { return Vec::new(); };
    array_slice(guide.get("coreComponents"))
        .iter()
        .filter(|entry| entry.is_object())
        .filter_map(|entry| {
            let item = entry
                .get("item")
                .and_then(|v| resolve_item_ref(v, tables))
                .or_else(|| normalize_item_pick(entry, tables))?;
            Some(json!({
                "item": item,
                "copies": opt_number_field(entry, "copies"),
            }))
        })
        .collect()
}

pub(crate) fn normalize_artifacts(guide: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    let Some(guide) = guide else { return Vec::new(); };
    array_slice(guide.get("artifacts"))
        .iter()
        .filter(|entry| entry.is_object())
        .filter_map(|entry| {
            let item = entry
                .get("item")
                .and_then(|v| resolve_item_ref(v, tables))
                .or_else(|| normalize_item_pick(entry, tables))?;
            let unit = entry.get("unit").and_then(|u| normalize_unit_like(u, tables));
            Some(json!({
                "item": item,
                "unit": unit,
                "holdRate": opt_number_field(entry, "holdRate"),
                "count": opt_number_field(entry, "count"),
                "avgPlacement": opt_number_field(entry, "avgPlacement"),
                "necessity": opt_number_field(entry, "necessity"),
                "delta": opt_number_field(entry, "delta"),
                "deckCount": opt_number_field(entry, "deckCount"),
            }))
        })
        .collect()
}

fn normalize_timeline_unit(entry: &Value, tables: Option<&CompTables>) -> Option<Value> {
    if !entry.is_object() {
        return None;
    }
    let unit = pick_object(entry, "unit")
        .and_then(|u| normalize_unit_like(u, tables))
        .or_else(|| normalize_unit_like(entry, tables))?;
    Some(json!({
        "unit": unit,
        "appearanceRate": opt_number_field(entry, "appearanceRate"),
    }))
}

pub(crate) fn normalize_timeline(guide: Option<&Value>, tables: Option<&CompTables>) -> Value {
    let Some(guide) = guide else {
        return json!({"available": false, "reason": null, "count": 0, "levels": []});
    };
    let Some(tl) = guide.get("timeline").filter(|v| v.is_object()) else {
        return json!({"available": false, "reason": null, "count": 0, "levels": []});
    };
    let levels: Vec<Value> = array_slice(tl.get("levels"))
        .iter()
        .filter(|entry| entry.is_object())
        .map(|entry| {
            let units: Vec<Value> = array_slice(entry.get("units"))
                .iter()
                .filter_map(|u| normalize_timeline_unit(u, tables))
                .collect();
            json!({
                "level": opt_number_field(entry, "level"),
                "stage": entry.get("stage").cloned().unwrap_or(Value::Null),
                "count": opt_number_field(entry, "count"),
                "averageRolls": opt_number_field(entry, "averageRolls"),
                "roundWinRate": opt_number_field(entry, "roundWinRate"),
                "units": units,
            })
        })
        .collect();
    let count = i64_field_or(tl, "count", levels.len() as i64);
    let available = tl
        .get("available")
        .and_then(Value::as_bool)
        .unwrap_or(!levels.is_empty());
    let reason = tl.get("reason").and_then(Value::as_str).map(|s| s.to_string());
    json!({
        "available": available,
        "reason": reason,
        "count": count,
        "levels": levels,
    })
}

pub(crate) fn normalize_item_priority(guide: Option<&Value>, tables: Option<&CompTables>) -> Vec<Value> {
    let Some(guide) = guide else { return Vec::new(); };
    array_slice(guide.get("itemPriority"))
        .iter()
        .filter(|entry| entry.is_object())
        .filter_map(|entry| {
            let unit = pick_object(entry, "unit")
                .and_then(|u| normalize_unit_like(u, tables))
                .or_else(|| normalize_unit_like(entry, tables))?;
            Some(json!({
                "unit": unit,
                "priority": opt_number_field(entry, "priority"),
                "dependency": opt_number_field(entry, "dependency"),
                "count": opt_number_field(entry, "count"),
                "core": normalize_item_pick_list(entry.get("core"), tables),
                "important": normalize_item_pick_list(entry.get("important"), tables),
                "optional": normalize_item_pick_list(entry.get("optional"), tables),
                "artifact": normalize_item_pick_list(entry.get("artifact"), tables),
                "radiant": normalize_item_pick_list(entry.get("radiant"), tables),
            }))
        })
        .collect()
}

fn normalize_emblem_items(entry: &Value, tables: Option<&CompTables>) -> Vec<Value> {
    if entry.get("items").is_some() {
        return normalize_item_pick_list(entry.get("items"), tables);
    }
    if let Some(item) = entry.get("item") {
        return resolve_item_ref(item, tables).into_iter().collect();
    }
    Vec::new()
}

pub(crate) fn normalize_emblems(
    guide: Option<&Value>,
    list_comp: Option<&Value>,
    tables: Option<&CompTables>,
) -> Vec<Value> {
    let mut source: Option<&Value> = None;
    if let Some(guide) = guide {
        if let Some(conditions) = guide.get("conditions").filter(|v| v.is_object()) {
            if let Some(emblem) = conditions.get("emblem").filter(|v| v.is_array()) {
                source = Some(emblem);
            }
        }
        if source.is_none() {
            if let Some(emblems) = guide.get("emblems").filter(|v| v.is_array()) {
                source = Some(emblems);
            }
        }
    }
    if source.is_none() {
        if let Some(list_comp) = list_comp {
            if let Some(emblems) = list_comp.get("emblems").filter(|v| v.is_array()) {
                source = Some(emblems);
            }
        }
    }
    let Some(source) = source else { return Vec::new(); };
    array_slice(Some(source))
        .iter()
        .filter(|entry| entry.is_object())
        .map(|entry| {
            json!({
                "items": normalize_emblem_items(entry, tables),
                "share": opt_number_field(entry, "share"),
                "count": opt_number_field(entry, "count"),
                "avgPlacement": opt_number_field(entry, "avgPlacement"),
                "delta": opt_number_field(entry, "delta"),
                "wearerStats": entry.get("wearerStats").cloned().unwrap_or(Value::Null),
            })
        })
        .collect()
}

fn normalize_augment_entry(entry: &Value) -> Option<Value> {
    if !entry.is_object() {
        return None;
    }
    let source = entry.get("augment").filter(|v| v.is_object()).unwrap_or(entry);
    let key = str_field(source, "key");
    let name = str_field(source, "name");
    if key.is_empty() && name.is_empty() && str_field(source, "apiName").is_empty() {
        // keep object-like entries with stats even if name missing
        if entry.get("avgPlacement").is_none() && entry.get("pickRate").is_none() {
            return None;
        }
    }
    let desc = {
        let d = str_field(source, "desc");
        if d.is_empty() { str_field(source, "description") } else { d }
    };
    let avg_placement = if entry.get("avgPlacement").is_some() {
        opt_number_field(entry, "avgPlacement")
    } else {
        opt_number_field(source, "avgPlacement")
    };
    let pick_rate = if entry.get("pickRate").is_some() {
        opt_number_field(entry, "pickRate")
    } else {
        opt_number_field(source, "pickRate")
    };
    let count = if entry.get("count").is_some() {
        opt_number_field(entry, "count")
    } else {
        opt_number_field(source, "count")
    };
    Some(json!({
        "key": if key.is_empty() { str_field(source, "apiName") } else { key },
        "name": name,
        "imageUrl": str_field(source, "imageUrl"),
        "desc": desc,
        "tier": source.get("tier").cloned().or_else(|| entry.get("tier").cloned()).unwrap_or(Value::Null),
        "avgPlacement": avg_placement,
        "pickRate": pick_rate,
        "count": count,
    }))
}

fn normalize_augment_list(value: Option<&Value>) -> Vec<Value> {
    array_slice(value).iter().filter_map(normalize_augment_entry).collect()
}

fn extract_augments_from_obj(obj: &Value) -> Option<Value> {
    let silver = obj.get("silver").or_else(|| obj.get("Silver"));
    let gold = obj.get("gold").or_else(|| obj.get("Gold"));
    let prismatic = obj
        .get("prismatic")
        .or_else(|| obj.get("Prismatic"))
        .or_else(|| obj.get("platinum"));
    if silver.is_none() && gold.is_none() && prismatic.is_none() {
        return None;
    }
    Some(json!({
        "silver": normalize_augment_list(silver),
        "gold": normalize_augment_list(gold),
        "prismatic": normalize_augment_list(prismatic),
    }))
}

pub(crate) fn normalize_recommended_augments(guide: Option<&Value>) -> Value {
    let empty = json!({"silver": [], "gold": [], "prismatic": []});
    let Some(guide) = guide else { return empty; };
    for key in [
        "recommendedAugments",
        "augmentRecommendations",
        "augmentRecommendation",
        "augmentsRecommendation",
        "augments",
    ] {
        if let Some(v) = guide.get(key).filter(|v| v.is_object()) {
            if let Some(found) = extract_augments_from_obj(v) {
                return found;
            }
        }
    }
    if let Some(obj) = guide.as_object() {
        for (k, v) in obj {
            if k.to_lowercase().contains("augment") {
                if v.is_object() {
                    if let Some(found) = extract_augments_from_obj(v) {
                        return found;
                    }
                }
            }
        }
    }
    empty
}


