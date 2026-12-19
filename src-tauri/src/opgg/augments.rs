use std::collections::HashMap;

use serde_json::{json, Value};

use super::helpers::{non_empty_str, str_field};
// ---------------------------------------------------------------------------
// 3.6 强化符文
// ---------------------------------------------------------------------------

pub(crate) fn op_tier_rank(op_tier: &str) -> Option<u8> {
    match op_tier {
        "OP" => Some(0),
        "S" => Some(1),
        "A" => Some(2),
        "B" => Some(3),
        "C" => Some(4),
        _ => None,
    }
}

pub(crate) fn normalize_augments_data(data: &Value) -> Result<Value, String> {
    let metadata = data
        .get("metadata")
        .filter(|v| v.is_object())
        .ok_or_else(|| "强化符文数据缺少 metadata".to_string())?;
    let meta_augments = metadata
        .get("augments")
        .and_then(Value::as_array)
        .ok_or_else(|| "强化符文数据缺少 metadata.augments".to_string())?;
    let ranking = data
        .get("augments")
        .and_then(Value::as_array)
        .ok_or_else(|| "强化符文数据缺少 augments 排行".to_string())?;

    let mut meta_map: HashMap<&str, &Value> = HashMap::new();
    for entry in meta_augments {
        if let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        {
            meta_map.entry(key).or_insert(entry);
        }
    }

    let mut rows: Vec<(u8, usize, Value)> = Vec::new();
    for (source_order, entry) in ranking.iter().enumerate() {
        let Some(key) = entry
            .get("key")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let Some(op_tier) = entry.get("opTier").and_then(Value::as_str) else {
            continue;
        };
        let Some(rank) = op_tier_rank(op_tier) else {
            continue;
        };
        let Some(meta_entry) = meta_map.get(key) else {
            continue;
        };
        rows.push((
            rank,
            source_order,
            json!({
                "key": key,
                "name": str_field(meta_entry, "name"),
                "description": str_field(meta_entry, "description"),
                "imageUrl": str_field(meta_entry, "imageUrl"),
                "rarity": str_field(meta_entry, "tier"),
                "opTier": op_tier,
            }),
        ));
    }
    rows.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let augments: Vec<Value> = rows.into_iter().map(|(_, _, value)| value).collect();

    let version = data
        .get("context")
        .and_then(|context| non_empty_str(context, "version"));
    let meta = json!({
        "patch": null,
        "version": version,
        "updatedAt": null,
    });
    Ok(json!({ "augments": augments, "meta": meta }))
}
