use std::collections::HashMap;

use serde_json::{json, Value};

use super::extract::ItemDetailRaw;
use super::helpers::{
    array_slice, bool_field, non_empty_str, number_field_or, str_field, value_to_i64,
};
// ---------------------------------------------------------------------------
// 3.7 装备图鉴
// ---------------------------------------------------------------------------

pub(crate) fn normalize_items_guide_data(data: &Value) -> Result<Value, String> {
    let items_raw = data
        .get("items")
        .and_then(Value::as_array)
        .ok_or_else(|| "装备图鉴数据缺少 items 列表".to_string())?;

    // 合成所需基础件按 key 从数据源自身解析 name / imageUrl。
    let mut ref_by_key: HashMap<&str, Value> = HashMap::new();
    for item in items_raw {
        if let Some(key) = item
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            ref_by_key.entry(key).or_insert_with(|| {
                json!({
                    "key": key,
                    "name": str_field(item, "name"),
                    "imageUrl": str_field(item, "imageUrl"),
                })
            });
        }
    }

    let mut items: Vec<Value> = Vec::with_capacity(items_raw.len());
    for item in items_raw {
        if !item.is_object() {
            continue;
        }
        let components: Vec<Value> = array_slice(item.get("compositions"))
            .iter()
            .filter_map(Value::as_str)
            .filter_map(|key| ref_by_key.get(key).cloned())
            .collect();
        items.push(json!({
            "key": str_field(item, "key"),
            "name": str_field(item, "name"),
            "imageUrl": str_field(item, "imageUrl"),
            "description": str_field(item, "description"),
            "category": str_field(item, "category"),
            "components": components,
            "isUncraftable": bool_field(item, "isUncraftable"),
        }));
    }
    let components: Vec<Value> = items
        .iter()
        .filter(|item| item.get("category").and_then(Value::as_str) == Some("component"))
        .cloned()
        .collect();

    let version = data.get("version").and_then(|value| match value {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    });
    let meta = json!({
        "patch": null,
        "version": version,
        "updatedAt": null,
    });
    Ok(json!({
        "items": items,
        "components": components,
        "meta": meta,
    }))
}

// ---------------------------------------------------------------------------
// 3.8 装备统计
// ---------------------------------------------------------------------------

/// 源装备统计条目的 `champions` 为对象数组：仅过滤掉非对象项，其余字段与数值原样透传。
pub(crate) fn normalize_item_stat_champions(value: Option<&Value>) -> Vec<Value> {
    array_slice(value)
        .iter()
        .filter(|champion| champion.is_object())
        .cloned()
        .collect()
}

pub(crate) fn normalize_item_stats_data(
    data: &Value,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    let metadata_items = data
        .get("metadata")
        .and_then(|m| m.get("items"))
        .and_then(Value::as_array)
        .ok_or_else(|| "装备统计数据缺少 metadata.items 列表".to_string())?;
    let stats_items = data
        .get("items")
        .and_then(Value::as_array)
        .ok_or_else(|| "装备统计数据缺少 items 列表".to_string())?;

    let mut meta_map: HashMap<&str, &Value> = HashMap::new();
    for entry in metadata_items {
        if let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            meta_map.entry(key).or_insert(entry);
        }
    }

    // 以统计列表源顺序稳定输出；按 key 与 metadata 内连接（找不到元数据的统计条目不输出）。
    let mut items = Vec::with_capacity(stats_items.len());
    for entry in stats_items {
        if !entry.is_object() {
            continue;
        }
        let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let Some(meta_entry) = meta_map.get(key) else {
            continue;
        };
        items.push(json!({
            "key": key,
            "name": str_field(meta_entry, "name"),
            "imageUrl": str_field(meta_entry, "imageUrl"),
            "category": str_field(meta_entry, "category"),
            "totalCount": number_field_or(entry, "totalCount", json!(0)),
            "winCount": number_field_or(entry, "winCount", json!(0)),
            "top4Count": number_field_or(entry, "top4Count", json!(0)),
            "avgPlacement": number_field_or(entry, "avgPlacement", json!(0.0)),
            "winRate": number_field_or(entry, "winRate", json!(0.0)),
            "top4Rate": number_field_or(entry, "top4Rate", json!(0.0)),
            "champions": normalize_item_stat_champions(entry.get("champions")),
        }));
    }

    let context = data.get("context");
    let version = context.and_then(|c| non_empty_str(c, "version"));
    let season = context.and_then(|c| c.get("season")).and_then(value_to_i64);
    let meta = json!({
        "version": version,
        "region": region,
        "tier": tier,
        "season": season,
    });
    Ok(json!({ "items": items, "meta": meta }))
}

// ---------------------------------------------------------------------------
// 3.9 装备详情（含装备统计与全量适配英雄）
// ---------------------------------------------------------------------------

/// 归一化 `detail.item`：白名单输出装备基础信息；`components` 按 `item.compositions[]` 顺序
/// 从 `metadata.items[]` join（保持重复项；解析不到的 key 保留为 `{key, name:"", imageUrl:""}`）；
/// `effects` 原样保留（对象/数组/null），`description` 保留原文。
pub(crate) fn normalize_item_detail_item(item: &Value, meta_items: &[Value]) -> Value {
    let mut item_meta: HashMap<&str, &Value> = HashMap::new();
    for entry in meta_items {
        if let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            item_meta.entry(key).or_insert(entry);
        }
    }
    let components: Vec<Value> = array_slice(item.get("compositions"))
        .iter()
        .filter_map(Value::as_str)
        .map(|key| match item_meta.get(key) {
            Some(meta) => json!({
                "key": key,
                "name": str_field(meta, "name"),
                "imageUrl": str_field(meta, "imageUrl"),
            }),
            None => json!({ "key": key, "name": "", "imageUrl": "" }),
        })
        .collect();
    json!({
        "key": str_field(item, "key"),
        "name": str_field(item, "name"),
        "imageUrl": str_field(item, "imageUrl"),
        "description": str_field(item, "description"),
        "category": str_field(item, "category"),
        "components": components,
        "effects": item.get("effects").cloned().unwrap_or(Value::Null),
        "statDescription": str_field(item, "statDescription"),
    })
}

pub(crate) fn normalize_item_detail(
    raw: &ItemDetailRaw,
    item_key: &str,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    if !raw.item.is_object() {
        return Err("装备详情缺少 item 数据".to_string());
    }
    if !raw.stats.is_object() {
        return Err("装备详情缺少 stats 数据".to_string());
    }
    if !raw.champions.is_array() {
        return Err("装备详情缺少 champions 数据".to_string());
    }

    let item = normalize_item_detail_item(&raw.item, array_slice(Some(&raw.meta_items)));
    let stats = json!({
        "totalCount": number_field_or(&raw.stats, "totalCount", json!(0)),
        "winCount": number_field_or(&raw.stats, "winCount", json!(0)),
        "top4Count": number_field_or(&raw.stats, "top4Count", json!(0)),
        "avgPlacement": number_field_or(&raw.stats, "avgPlacement", json!(0.0)),
        "winRate": number_field_or(&raw.stats, "winRate", json!(0.0)),
        "top4Rate": number_field_or(&raw.stats, "top4Rate", json!(0.0)),
    });

    // 适配英雄元数据按 key 建索引（name / imageUrl），供全量 champions 顺序 join。
    let mut champ_meta: HashMap<&str, &Value> = HashMap::new();
    for entry in array_slice(Some(&raw.meta_champions)) {
        if let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            champ_meta.entry(key).or_insert(entry);
        }
    }
    let mut champions: Vec<Value> = Vec::new();
    for entry in array_slice(Some(&raw.champions)) {
        if !entry.is_object() {
            continue;
        }
        let key = str_field(entry, "key");
        let character_id = str_field(entry, "characterId");
        let join_key = if character_id.is_empty() {
            key.as_str()
        } else {
            character_id.as_str()
        };
        let meta = champ_meta.get(join_key);
        champions.push(json!({
            "key": key,
            "characterId": character_id,
            "name": meta.map(|m| str_field(m, "name")).unwrap_or_default(),
            "imageUrl": meta.map(|m| str_field(m, "imageUrl")).unwrap_or_default(),
            "totalCount": number_field_or(entry, "totalCount", json!(0)),
            "winCount": number_field_or(entry, "winCount", json!(0)),
            "top4Count": number_field_or(entry, "top4Count", json!(0)),
            "avgPlacement": number_field_or(entry, "avgPlacement", json!(0.0)),
            "winRate": number_field_or(entry, "winRate", json!(0.0)),
            "top4Rate": number_field_or(entry, "top4Rate", json!(0.0)),
        }));
    }

    let version = non_empty_str(&raw.context, "version");
    let season = raw.context.get("season").and_then(value_to_i64);
    let meta = json!({
        "version": version,
        "region": region,
        "tier": tier,
        "season": season,
    });
    Ok(json!({
        "itemKey": item_key,
        "item": item,
        "stats": stats,
        "champions": champions,
        "meta": meta,
    }))
}
