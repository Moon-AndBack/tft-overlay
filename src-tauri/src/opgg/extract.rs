use serde_json::{Map, Value};

use super::flight::{is_row_ref, FlightDoc};
// ---------------------------------------------------------------------------
// 各模块响应提取（定位数据对象 + 还原引用）
// ---------------------------------------------------------------------------

pub(crate) fn is_comps_payload(map: &Map<String, Value>) -> bool {
    let tables_ok = map
        .get("tables")
        .map(|t| {
            t.get("champions").map(Value::is_array).unwrap_or(false)
                && t.get("items").map(Value::is_array).unwrap_or(false)
                && t.get("traits").map(Value::is_array).unwrap_or(false)
        })
        .unwrap_or(false);
    let value_ok = map
        .get("value")
        .map(|v| {
            v.get("comps").map(Value::is_array).unwrap_or(false)
                && v.get("generation").map(Value::is_object).unwrap_or(false)
        })
        .unwrap_or(false);
    tables_ok && value_ok
}

pub(crate) fn extract_comps_payload(doc: &FlightDoc) -> Result<Value, String> {
    let raw = doc
        .find_in_rows(&is_comps_payload)
        .ok_or_else(|| "响应中缺少阵容列表数据（payload）".to_string())?;
    Ok(doc.deep_resolve(raw))
}

pub(crate) struct CompDetailRaw {
    /// 已还原引用的 `initialDetail.data`（comp / guide / generation / filters 等）。
    pub(crate) initial_data: Value,
    /// 同一响应里的列表 payload（`tables` + `value`），用于取 `integratedTier` 与 `styleLevels`。
    pub(crate) payload: Option<Value>,
}

pub(crate) fn has_initial_detail(map: &Map<String, Value>) -> bool {
    map.get("initialDetail")
        .and_then(|v| v.get("data"))
        .and_then(|d| d.get("comp"))
        .map(Value::is_object)
        .unwrap_or(false)
}

pub(crate) fn extract_comp_detail(doc: &FlightDoc) -> Result<CompDetailRaw, String> {
    let props = doc
        .find_in_rows(&has_initial_detail)
        .ok_or_else(|| "响应中缺少阵容详情数据（initialDetail）".to_string())?;
    let initial_detail = props
        .get("initialDetail")
        .ok_or_else(|| "响应中缺少阵容详情数据（initialDetail）".to_string())?;
    let initial_detail = doc.deep_resolve(initial_detail);
    let initial_data = initial_detail
        .get("data")
        .filter(|v| v.is_object())
        .cloned()
        .ok_or_else(|| "阵容详情缺少 data 数据".to_string())?;
    let payload = match props.get("payload") {
        Some(payload) => Some(doc.deep_resolve(payload)),
        None => doc
            .find_in_rows(&is_comps_payload)
            .map(|payload| doc.deep_resolve(payload)),
    };
    Ok(CompDetailRaw {
        initial_data,
        payload,
    })
}

pub(crate) fn is_champions_tab_data(map: &Map<String, Value>) -> bool {
    map.get("tab").and_then(Value::as_str) == Some("champion")
        && map.get("context").map(Value::is_object).unwrap_or(false)
        && map
            .get("metadata")
            .and_then(|m| m.get("champions"))
            .map(Value::is_array)
            .unwrap_or(false)
        && map.get("champions").map(Value::is_array).unwrap_or(false)
}

pub(crate) fn is_augments_tab_data(map: &Map<String, Value>) -> bool {
    map.get("tab").and_then(Value::as_str) == Some("augments")
        && map.get("context").map(Value::is_object).unwrap_or(false)
        && map
            .get("metadata")
            .and_then(|m| m.get("augments"))
            .map(Value::is_array)
            .unwrap_or(false)
        && map.get("augments").map(Value::is_array).unwrap_or(false)
}

pub(crate) fn is_items_guide_data(map: &Map<String, Value>) -> bool {
    map.get("tab").and_then(Value::as_str) == Some("items")
        && map.get("items").map(Value::is_array).unwrap_or(false)
        && map.get("version").is_some()
}

pub(crate) fn is_item_stats_data(map: &Map<String, Value>) -> bool {
    map.get("tab").and_then(Value::as_str) == Some("item")
        && map.get("context").map(Value::is_object).unwrap_or(false)
        && map
            .get("metadata")
            .and_then(|m| m.get("items"))
            .map(Value::is_array)
            .unwrap_or(false)
        && map.get("items").map(Value::is_array).unwrap_or(false)
}

pub(crate) fn extract_tab_data<F>(
    doc: &FlightDoc,
    predicate: &F,
    label: &str,
) -> Result<Value, String>
where
    F: Fn(&Map<String, Value>) -> bool,
{
    let raw = doc
        .find_in_rows(predicate)
        .ok_or_else(|| format!("响应中缺少{label}数据"))?;
    Ok(doc.deep_resolve(raw))
}

pub(crate) fn has_champion_detail(map: &Map<String, Value>) -> bool {
    map.get("detail")
        .map(|detail| {
            detail.get("data").map(Value::is_object).unwrap_or(false)
                && detail.get("builds").map(Value::is_array).unwrap_or(false)
        })
        .unwrap_or(false)
}

pub(crate) fn extract_champion_detail(doc: &FlightDoc) -> Result<Value, String> {
    let props = doc
        .find_in_rows(&has_champion_detail)
        .ok_or_else(|| "响应中缺少英雄详情数据（detail）".to_string())?;
    let detail = props
        .get("detail")
        .ok_or_else(|| "响应中缺少英雄详情数据（detail）".to_string())?;
    Ok(doc.deep_resolve(detail))
}

/// 装备详情（`opgg_item_detail`）的 flight 容器谓词：`detail` 对象含 `data` 对象，且
/// `item` / `stats` 为对象或行引用、`champions` 为数组或行引用（实测 `item` / `stats`
/// 是指向 `data.metadata.items[i]` / `data.items[i]` 的行引用，内联对象同样接受）。
pub(crate) fn is_object_or_ref(value: Option<&Value>) -> bool {
    match value {
        Some(Value::Object(_)) => true,
        Some(Value::String(s)) => is_row_ref(s),
        _ => false,
    }
}

pub(crate) fn is_array_or_ref(value: Option<&Value>) -> bool {
    match value {
        Some(Value::Array(_)) => true,
        Some(Value::String(s)) => is_row_ref(s),
        _ => false,
    }
}

pub(crate) fn has_item_detail(map: &Map<String, Value>) -> bool {
    let Some(detail) = map.get("detail").and_then(Value::as_object) else {
        return false;
    };
    detail.get("data").map(Value::is_object).unwrap_or(false)
        && is_object_or_ref(detail.get("item"))
        && is_object_or_ref(detail.get("stats"))
        && is_array_or_ref(detail.get("champions"))
}

/// 只保存装备详情所需的已还原子树（不还原整棵 `detail.data`，避免无谓遍历全部统计/元数据）。
#[derive(Debug)]
pub(crate) struct ItemDetailRaw {
    pub(crate) item: Value,
    pub(crate) stats: Value,
    pub(crate) champions: Value,
    pub(crate) context: Value,
    pub(crate) meta_champions: Value,
    pub(crate) meta_items: Value,
}

pub(crate) fn resolve_detail_subtree(doc: &FlightDoc, value: Option<&Value>) -> Value {
    value.map(|v| doc.deep_resolve(v)).unwrap_or(Value::Null)
}

pub(crate) fn extract_item_detail(doc: &FlightDoc) -> Result<ItemDetailRaw, String> {
    let props = doc
        .find_in_rows(&has_item_detail)
        .ok_or_else(|| "响应中缺少装备详情数据（detail）".to_string())?;
    let detail = props
        .get("detail")
        .and_then(Value::as_object)
        .ok_or_else(|| "响应中缺少装备详情数据（detail）".to_string())?;
    let status = detail.get("status").and_then(Value::as_str).unwrap_or("");
    if status != "ready" {
        return Err(format!("装备详情数据尚未就绪（status={status}）"));
    }
    let data = detail.get("data").and_then(Value::as_object);
    let metadata = data
        .and_then(|d| d.get("metadata"))
        .and_then(Value::as_object);

    let item = resolve_detail_subtree(doc, detail.get("item"));
    if !item.is_object() {
        return Err("装备详情缺少 item 数据".to_string());
    }
    let stats = resolve_detail_subtree(doc, detail.get("stats"));
    if !stats.is_object() {
        return Err("装备详情缺少 stats 数据".to_string());
    }
    let champions = resolve_detail_subtree(doc, detail.get("champions"));
    if !champions.is_array() {
        return Err("装备详情缺少 champions 数据".to_string());
    }

    Ok(ItemDetailRaw {
        item,
        stats,
        champions,
        context: resolve_detail_subtree(doc, data.and_then(|d| d.get("context"))),
        meta_champions: resolve_detail_subtree(doc, metadata.and_then(|m| m.get("champions"))),
        meta_items: resolve_detail_subtree(doc, metadata.and_then(|m| m.get("items"))),
    })
}
