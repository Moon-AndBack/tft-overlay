use chrono::{NaiveDateTime, SecondsFormat, Utc};
use serde_json::{json, Value};
// ---------------------------------------------------------------------------
// 参数 / 时间 / 类型辅助
// ---------------------------------------------------------------------------

pub(crate) fn normalize_param(value: Option<String>, default: &str) -> String {
    match value {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                default.to_string()
            } else {
                trimmed.to_string()
            }
        }
        None => default.to_string(),
    }
}

/// 可选参数归一化：trim 后为空串视为未传（`None`）。
pub(crate) fn normalize_optional_param(value: Option<String>) -> Option<String> {
    value
        .map(|raw| raw.trim().to_string())
        .filter(|trimmed| !trimmed.is_empty())
}

pub(crate) fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// `generation.runId`（形如 `20261216T211106Z`）→ `2026-12-16T21:11:06.000Z`。
pub(crate) fn run_id_to_iso(run_id: &str) -> Option<String> {
    let naive = NaiveDateTime::parse_from_str(run_id, "%Y%m%dT%H%M%SZ").ok()?;
    Some(naive.and_utc().to_rfc3339_opts(SecondsFormat::Millis, true))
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

/// 严格整数：小数（如 `2.5`）返回 None，不四舍五入；用于棋盘格编号等必须为整数的字段。
pub(crate) fn value_to_strict_i64(value: &Value) -> Option<i64> {
    match value {
        Value::Number(n) => n.as_i64().or_else(|| {
            n.as_f64()
                .filter(|f| f.is_finite() && f.fract() == 0.0)
                .map(|f| f as i64)
        }),
        Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
}

pub(crate) fn array_slice<'a>(value: Option<&'a Value>) -> &'a [Value] {
    value
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

pub(crate) fn non_empty_str(value: &Value, key: &str) -> Option<String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

pub(crate) fn str_field(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

/// 字符串数组字段（如英雄 `unlock`）：缺失/非数组默认 `[]`；元素仅保留字符串并去除首尾空白，
/// 其余文案原样保留，空白元素跳过。源值为单个字符串时按单元素数组归一，其他类型按缺失处理。
pub(crate) fn string_list_field(value: &Value, key: &str) -> Vec<String> {
    match value.get(key) {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect(),
        Some(Value::String(s)) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                Vec::new()
            } else {
                vec![trimmed.to_string()]
            }
        }
        _ => Vec::new(),
    }
}

pub(crate) fn bool_field(value: &Value, key: &str) -> bool {
    value.get(key).and_then(Value::as_bool).unwrap_or(false)
}

pub(crate) fn f64_field(value: &Value, key: &str) -> f64 {
    value.get(key).and_then(value_to_f64).unwrap_or(0.0)
}

pub(crate) fn i64_field(value: &Value, key: &str) -> Option<i64> {
    value.get(key).and_then(value_to_i64)
}

pub(crate) fn i64_field_or(value: &Value, key: &str, default: i64) -> i64 {
    i64_field(value, key).unwrap_or(default)
}

/// 保留源数字类型（整数 / 小数）的可空数字字段；缺失或类型不符返回 null。
pub(crate) fn opt_number_field(value: &Value, key: &str) -> Value {
    match value.get(key) {
        Some(Value::Number(n)) => Value::Number(n.clone()),
        Some(Value::String(s)) => s
            .trim()
            .parse::<i64>()
            .ok()
            .map(|n| json!(n))
            .or_else(|| {
                s.trim()
                    .parse::<f64>()
                    .ok()
                    .filter(|f| f.is_finite())
                    .map(|f| json!(f))
            })
            .unwrap_or(Value::Null),
        _ => Value::Null,
    }
}

/// 同 `opt_number_field`，但缺失/类型不符时回退到指定默认值；源为数字时保留其整数/小数形态。
pub(crate) fn number_field_or(value: &Value, key: &str, default: Value) -> Value {
    match opt_number_field(value, key) {
        Value::Null => default,
        other => other,
    }
}
