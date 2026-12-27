use std::future::Future;
use std::path::Path;

use serde_json::{json, Value};

use super::helpers::now_iso;

// ---------------------------------------------------------------------------
// SQLite 缓存（opgg_cache 表；旧 JSON 文件缓存保持原样、不再读写）
// 失败时回退到最近一次成功缓存。
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub(crate) struct CacheEntry {
    pub(crate) cached_at: String,
    pub(crate) payload: Value,
}

pub(crate) fn read_cache(db_path: &Path, module: &str, key: &str) -> Option<CacheEntry> {
    // 默认路径复用进程级共享连接；测试注入的临时路径仍按需打开。
    let (cached_at, payload) =
        crate::db::with_connection(db_path, |conn| crate::db::cache_read_at(conn, module, key))
            .ok()??;
    Some(CacheEntry { cached_at, payload })
}

pub(crate) fn write_cache(
    db_path: &Path,
    module: &str,
    key: &str,
    payload: &Value,
    cached_at: &str,
) -> Result<(), String> {
    crate::db::with_connection(db_path, |conn| {
        crate::db::cache_write_at(conn, module, key, payload, cached_at)
    })?
}

pub(crate) fn cleanup_module_cache_except(db_path: &Path, module: &str, keep_key: &str) {
    let res = crate::db::with_connection(db_path, |conn| {
        crate::db::cache_delete_module_except(conn, module, keep_key)
    });
    match res {
        Ok(Ok(_)) => {}
        Ok(Err(err)) | Err(err) => eprintln!("[opgg-cache] {err}"),
    }
}

pub(crate) fn cleanup_comp_detail_cache_except(db_path: &Path, module: &str, keep_key: &str, deck_id: &str) {
    let res = crate::db::with_connection(db_path, |conn| {
        crate::db::cache_delete_comp_detail_same_deck_except(conn, module, keep_key, deck_id)
    });
    match res {
        Ok(Ok(_)) => {}
        Ok(Err(err)) | Err(err) => eprintln!("[opgg-cache] {err}"),
    }
}

pub(crate) fn is_fresh_cache_result(value: &Value) -> bool {
    value
        .get("cache")
        .and_then(|c| c.get("fromCache"))
        .and_then(|v| v.as_bool())
        == Some(false)
}

/// 在 payload 顶层附加契约要求的 `cache` 字段。
pub(crate) fn attach_cache(payload: Value, from_cache: bool, cached_at: Option<&str>) -> Value {
    let cache = json!({ "fromCache": from_cache, "cachedAt": cached_at });
    match payload {
        Value::Object(mut map) => {
            map.insert("cache".to_string(), cache);
            Value::Object(map)
        }
        other => json!({ "data": other, "cache": cache }),
    }
}

/// 抓取 + 归一化（`fetch` 产出不含 `cache` 的完整 payload）的统一包装：
/// - 成功：写缓存，返回 `fromCache: false` + 本次写入时间（写缓存失败时为 null，不因缓存失败影响主流程）；
/// - 失败：有缓存则返回缓存 payload 与 `fromCache: true` + 原缓存写入时间；无缓存返回中文 Err。
pub(crate) async fn fetch_with_cache<Fut>(
    db_path: &Path,
    module: &str,
    key: &str,
    label: &str,
    fetch: Fut,
) -> Result<Value, String>
where
    Fut: Future<Output = Result<Value, String>>,
{
    match fetch.await {
        Ok(payload) => {
            let now = now_iso();
            let cached_at = match write_cache(db_path, module, key, &payload, &now) {
                Ok(()) => Some(now),
                Err(_) => None,
            };
            Ok(attach_cache(payload, false, cached_at.as_deref()))
        }
        Err(reason) => {
            if let Some(entry) = read_cache(db_path, module, key) {
                return Ok(attach_cache(entry.payload, true, Some(&entry.cached_at)));
            }
            if reason.starts_with("未找到") {
                Err(reason)
            } else {
                Err(format!("{label}失败且无可用缓存: {reason}"))
            }
        }
    }
}
