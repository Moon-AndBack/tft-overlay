use chrono::{SecondsFormat, Utc};
use serde_json::{json, Value};

use super::MCP_SOURCE;
// ---------------------------------------------------------------------------
// 参数 / 时间 / 数值辅助
// ---------------------------------------------------------------------------

pub(crate) fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub(crate) fn value_to_f64(value: &Value) -> Option<f64> {
    match value {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok().filter(|f| f.is_finite()),
        _ => None,
    }
}

pub(crate) fn value_to_i64(value: &Value) -> Option<i64> {
    match value {
        Value::Number(n) => n.as_i64().or_else(|| {
            n.as_f64()
                .filter(|f| f.is_finite())
                .map(|f| f.round() as i64)
        }),
        Value::String(s) => s.trim().parse::<i64>().ok().or_else(|| {
            s.trim()
                .parse::<f64>()
                .ok()
                .filter(|f| f.is_finite())
                .map(|f| f.round() as i64)
        }),
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// 归一化
// ---------------------------------------------------------------------------

/// 将 MCP 工具返回的数组归一化为 `champions` 列表。取舍：
/// - 顶层不是数组 → `Err`（协议 / 解析失败，可触发缓存回退）；
/// - 非对象条目、`characterId` 缺失 / 非字符串 / 空白 → 跳过（无法识别英雄，不输出无意义条目）；
/// - 数值字段缺失或类型不符 → 按契约缺失约定补 `0` / `0.0`；整数计数四舍五入，浮点过滤非有限值；
/// - 输出字段固定为 7 个，顺序保持源顺序（源已按 totalCount 降序）。
pub(crate) fn normalize_champions(raw: &Value) -> Result<Vec<Value>, String> {
    let items = raw
        .as_array()
        .ok_or_else(|| "MCP 工具返回的数据不是数组".to_string())?;
    let mut champions = Vec::with_capacity(items.len());
    for entry in items {
        if !entry.is_object() {
            continue;
        }
        let Some(character_id) = entry
            .get("characterId")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        champions.push(json!({
            "characterId": character_id,
            "totalCount": entry.get("totalCount").and_then(value_to_i64).unwrap_or(0),
            "winCount": entry.get("winCount").and_then(value_to_i64).unwrap_or(0),
            "top4Count": entry.get("top4Count").and_then(value_to_i64).unwrap_or(0),
            "winRate": entry.get("winRate").and_then(value_to_f64).unwrap_or(0.0),
            "top4Rate": entry.get("top4Rate").and_then(value_to_f64).unwrap_or(0.0),
            "avgPlacement": entry.get("avgPlacement").and_then(value_to_f64).unwrap_or(0.0),
        }));
    }
    Ok(champions)
}

/// 组装不含 `cache` 的完整 payload（也是写入缓存的内容）。
pub(crate) fn build_payload(item_key: &str, champions: Vec<Value>, fetched_at: &str) -> Value {
    json!({
        "itemKey": item_key,
        "champions": champions,
        "meta": { "source": MCP_SOURCE, "fetchedAt": fetched_at },
    })
}
