use std::collections::HashMap;

use serde_json::{json, Map, Value};

use super::helpers::{
    array_slice, f64_field, i64_field_or, non_empty_str, str_field, string_list_field,
    value_to_f64, value_to_i64,
};
// ---------------------------------------------------------------------------
// 3.4 / 3.5 英雄列表与详情
// ---------------------------------------------------------------------------

pub(crate) fn normalize_champion_stats(stats: Option<&Value>) -> Value {
    let source = stats.filter(|v| v.is_object());
    let field = |key: &str| source.and_then(|s| s.get(key));
    json!({
        "totalCount": field("totalCount").and_then(value_to_i64).unwrap_or(0),
        "winCount": field("winCount").and_then(value_to_i64).unwrap_or(0),
        "top4Count": field("top4Count").and_then(value_to_i64).unwrap_or(0),
        "avgPlacement": field("avgPlacement").and_then(value_to_f64).unwrap_or(0.0),
        "winRate": field("winRate").and_then(value_to_f64).unwrap_or(0.0),
        "top4Rate": field("top4Rate").and_then(value_to_f64).unwrap_or(0.0),
    })
}

pub(crate) fn normalize_champion(meta_champ: &Value, stats: &Value) -> Value {
    let tile = str_field(meta_champ, "tileImageUrl");
    let image_url = if tile.is_empty() {
        str_field(meta_champ, "imageUrl")
    } else {
        tile
    };
    let traits: Vec<Value> = array_slice(meta_champ.get("traits"))
        .iter()
        .filter_map(|trait_ref| {
            if !trait_ref.is_object() {
                return None;
            }
            let mut obj = Map::new();
            if let Some(key) = trait_ref
                .get("key")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                obj.insert("key".to_string(), json!(key));
            }
            obj.insert("name".to_string(), json!(str_field(trait_ref, "name")));
            if let Some(image) = trait_ref
                .get("imageUrl")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                obj.insert("imageUrl".to_string(), json!(image));
            }
            Some(Value::Object(obj))
        })
        .collect();
    let ability = meta_champ.get("ability").filter(|v| v.is_object());
    json!({
        "key": str_field(meta_champ, "key"),
        "name": str_field(meta_champ, "name"),
        "cost": i64_field_or(meta_champ, "cost", 0),
        "imageUrl": image_url,
        "traits": traits,
        "stats": stats,
        "ability": {
            "name": ability.map(|a| str_field(a, "name")).unwrap_or_default(),
            "description": ability.map(|a| str_field(a, "description")).unwrap_or_default(),
            "imageUrl": ability.map(|a| str_field(a, "imageUrl")).unwrap_or_default(),
        },
        "role": str_field(meta_champ, "role"),
        "unlock": string_list_field(meta_champ, "unlock"),
    })
}

pub(crate) fn champion_stats_map(champions: &[Value]) -> HashMap<String, &Value> {
    let mut map = HashMap::new();
    for entry in champions {
        if !entry.is_object() {
            continue;
        }
        for key_name in ["characterId", "key"] {
            if let Some(key) = entry
                .get(key_name)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                map.entry(key.to_string()).or_insert(entry);
            }
        }
    }
    map
}

pub(crate) fn normalize_champions_data(data: &Value, region: &str) -> Result<Value, String> {
    let metadata = data
        .get("metadata")
        .filter(|v| v.is_object())
        .ok_or_else(|| "英雄数据缺少 metadata".to_string())?;
    let meta_champions = metadata
        .get("champions")
        .and_then(Value::as_array)
        .ok_or_else(|| "英雄数据缺少 metadata.champions".to_string())?;
    let stats_list = array_slice(data.get("champions"));
    let stats_map = champion_stats_map(stats_list);

    let champions: Vec<Value> = meta_champions
        .iter()
        .filter(|entry| entry.is_object())
        .map(|meta_champ| {
            let key = str_field(meta_champ, "key");
            let stats = normalize_champion_stats(stats_map.get(&key).copied());
            normalize_champion(meta_champ, &stats)
        })
        .collect();

    let version = data
        .get("context")
        .and_then(|context| non_empty_str(context, "version"));
    let meta = json!({
        "patch": null,
        "version": version,
        "region": region,
        "updatedAt": null,
    });
    Ok(json!({ "champions": champions, "meta": meta }))
}

pub(crate) fn build_item_meta_map(items: &[Value]) -> HashMap<String, (String, String, String)> {
    let mut map = HashMap::new();
    for item in items {
        let key = str_field(item, "key");
        if key.is_empty() {
            continue;
        }
        map.entry(key).or_insert_with(|| {
            (
                str_field(item, "name"),
                str_field(item, "imageUrl"),
                str_field(item, "category"),
            )
        });
    }
    map
}

pub(crate) fn normalize_item_build(
    entry: &Value,
    items_meta: &HashMap<String, (String, String, String)>,
) -> Option<Value> {
    if !entry.is_object() {
        return None;
    }
    let items: Vec<Value> = array_slice(entry.get("itemNames"))
        .iter()
        .filter_map(Value::as_str)
        .filter_map(|key| {
            items_meta.get(key).map(|(name, image_url, category)| {
                json!({
                    "key": key,
                    "name": name,
                    "imageUrl": image_url,
                    "category": category,
                })
            })
        })
        .collect();
    Some(json!({
        "items": items,
        "itemCount": i64_field_or(entry, "itemCount", 0),
        "totalChampionCount": i64_field_or(entry, "totalChampionCount", 0),
        "totalCount": i64_field_or(entry, "totalCount", 0),
        "winCount": i64_field_or(entry, "winCount", 0),
        "top4Count": i64_field_or(entry, "top4Count", 0),
        "avgPlacement": f64_field(entry, "avgPlacement"),
        "winRate": f64_field(entry, "winRate"),
        "top4Rate": f64_field(entry, "top4Rate"),
    }))
}

pub(crate) fn normalize_champion_detail(
    detail: &Value,
    champion_key: &str,
    region: &str,
    tier: &str,
) -> Result<Value, String> {
    let _ = tier; // 段位只影响源站统计口径，返回结构不单独回显
    let data = detail
        .get("data")
        .filter(|v| v.is_object())
        .ok_or_else(|| "英雄详情缺少 data 数据".to_string())?;
    let meta_champions = array_slice(data.get("metadata").and_then(|m| m.get("champions")));
    let meta_champ = data
        .get("champion")
        .filter(|v| v.is_object())
        .or_else(|| {
            meta_champions
                .iter()
                .find(|entry| str_field(entry, "key") == champion_key)
        })
        .ok_or_else(|| format!("未找到该英雄（championKey={champion_key}）"))?;

    let stats_source = detail.get("stats").filter(|v| v.is_object()).or_else(|| {
        array_slice(data.get("champions")).iter().find(|entry| {
            let character_id = str_field(entry, "characterId");
            let key = str_field(entry, "key");
            (!character_id.is_empty() && character_id == champion_key)
                || (!key.is_empty() && key == champion_key)
        })
    });
    let stats = normalize_champion_stats(stats_source);
    let champion = normalize_champion(meta_champ, &stats);

    let items_meta = build_item_meta_map(array_slice(
        data.get("metadata").and_then(|m| m.get("items")),
    ));
    let builds_raw = detail
        .get("builds")
        .filter(|v| v.is_array())
        .or_else(|| data.get("builds"));
    let builds: Vec<Value> = array_slice(builds_raw)
        .iter()
        .filter_map(|entry| normalize_item_build(entry, &items_meta))
        .collect();

    let recommendations_raw = detail
        .get("recommendations")
        .filter(|v| v.is_array())
        .or_else(|| data.get("recommendations"));
    let single_items: Vec<Value> = array_slice(recommendations_raw)
        .iter()
        .filter(|entry| array_slice(entry.get("itemNames")).len() == 1)
        .filter_map(|entry| normalize_item_build(entry, &items_meta))
        .collect();

    let version = data
        .get("context")
        .and_then(|context| non_empty_str(context, "version"));
    let meta = json!({
        "patch": null,
        "version": version,
        "region": region,
        "updatedAt": null,
    });
    Ok(json!({
        "champion": champion,
        "stats": stats,
        "builds": builds,
        "singleItems": single_items,
        "meta": meta,
    }))
}
