use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::MAX_FLIGHT_REF_DEPTH;
// ---------------------------------------------------------------------------
// RSC flight 文本解析与引用还原
// ---------------------------------------------------------------------------

/// 解析后的 flight 文档：`行 id（小写十六进制） → 该行可解析为 JSON 的负载`。
///
/// - 每行形如 `<hex-id>:<payload>`；非十六进制 id、`:HL[...]`、纯文本行忽略；
/// - 引用形如 `$<row-id>:<seg>:<seg>...`，段为数组下标（十进制）或对象键；
/// - 在 React 元素元组 `["$", type, key, props]` 上，段 `props` 取下标 3；
/// - `$undefined` 还原为 `null`；`$L...` 等客户端引用与非引用字符串原样保留。
#[derive(Debug, Default)]
pub(crate) struct FlightDoc {
    pub(crate) rows: BTreeMap<String, Value>,
}

pub(crate) fn walk_ref_path<'a>(row: &'a Value, path: &str) -> Option<&'a Value> {
    let mut current = row;
    for segment in path.split(':') {
        if segment.is_empty() {
            return None;
        }
        if segment.bytes().all(|b| b.is_ascii_digit()) {
            let index: usize = segment.parse().ok()?;
            current = current.as_array()?.get(index)?;
        } else if segment == "props" && current.is_array() {
            current = current.as_array()?.get(3)?;
        } else {
            current = current.as_object()?.get(segment)?;
        }
    }
    Some(current)
}

pub(crate) fn is_row_ref(reference: &str) -> bool {
    let Some(rest) = reference.strip_prefix('$') else {
        return false;
    };
    let Some(colon) = rest.find(':') else {
        return false;
    };
    let row_id = &rest[..colon];
    !row_id.is_empty() && row_id.bytes().all(|b| b.is_ascii_hexdigit())
}

pub(crate) fn find_object<'a, F>(value: &'a Value, predicate: &F) -> Option<&'a Value>
where
    F: Fn(&Map<String, Value>) -> bool,
{
    match value {
        Value::Object(map) => {
            if predicate(map) {
                return Some(value);
            }
            for child in map.values() {
                if let Some(found) = find_object(child, predicate) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(items) => {
            for child in items {
                if let Some(found) = find_object(child, predicate) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

impl FlightDoc {
    pub(crate) fn parse(text: &str) -> Self {
        let mut rows = BTreeMap::new();
        for raw_line in text.split('\n') {
            let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
            let Some(colon) = line.find(':') else {
                continue;
            };
            if colon == 0 {
                continue;
            }
            let id = &line[..colon];
            if !id.bytes().all(|b| b.is_ascii_hexdigit()) {
                continue;
            }
            let body = line[colon + 1..].trim_start();
            let first = body.as_bytes().first().copied();
            if !matches!(first, Some(b'{') | Some(b'[') | Some(b'"')) {
                continue;
            }
            if let Ok(parsed) = serde_json::from_str::<Value>(body) {
                rows.insert(id.to_ascii_lowercase(), parsed);
            }
        }
        Self { rows }
    }

    pub(crate) fn resolve_ref(&self, reference: &str, depth: usize) -> Option<Value> {
        if depth >= MAX_FLIGHT_REF_DEPTH || !is_row_ref(reference) {
            return None;
        }
        let rest = reference.strip_prefix('$')?;
        let colon = rest.find(':')?;
        let row_id = rest[..colon].to_ascii_lowercase();
        let path = &rest[colon + 1..];
        let row = self.rows.get(&row_id)?;
        let target = walk_ref_path(row, path)?;
        match target {
            Value::String(s) if s == "$undefined" => Some(Value::Null),
            Value::String(s) if is_row_ref(s) => self.resolve_ref(s, depth + 1),
            other => Some(other.clone()),
        }
    }

    pub(crate) fn deep_resolve_value(&self, value: &Value, depth: usize) -> Value {
        if depth >= MAX_FLIGHT_REF_DEPTH {
            return value.clone();
        }
        match value {
            Value::String(s) if s == "$undefined" => Value::Null,
            Value::String(s) if is_row_ref(s) => match self.resolve_ref(s, 0) {
                Some(resolved) => self.deep_resolve_value(&resolved, depth + 1),
                None => value.clone(),
            },
            Value::Array(items) => Value::Array(
                items
                    .iter()
                    .map(|item| self.deep_resolve_value(item, depth + 1))
                    .collect(),
            ),
            Value::Object(map) => Value::Object(
                map.iter()
                    .map(|(k, v)| (k.clone(), self.deep_resolve_value(v, depth + 1)))
                    .collect(),
            ),
            other => other.clone(),
        }
    }

    pub(crate) fn deep_resolve(&self, value: &Value) -> Value {
        self.deep_resolve_value(value, 0)
    }

    pub(crate) fn find_in_rows<'a, F>(&'a self, predicate: &F) -> Option<&'a Value>
    where
        F: Fn(&Map<String, Value>) -> bool,
    {
        self.rows
            .values()
            .find_map(|row| find_object(row, predicate))
    }
}
