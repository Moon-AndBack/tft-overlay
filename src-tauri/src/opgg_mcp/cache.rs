use std::future::Future;
use std::path::Path;

use serde_json::{json, Value};

use super::normalize::{build_payload, now_iso};
use super::rpc::fetch_item_champions;
use super::MODULE_ITEM_CHAMPIONS;

// ---------------------------------------------------------------------------
// SQLite 缓存（opgg_cache 表；旧 JSON 文件缓存保持原样、不再读写）
// 按 itemKey 一条记录；失败时回退最近一次成功缓存。
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub(crate) struct CacheEntry {
    pub(crate) cached_at: String,
    pub(crate) payload: Value,
}

pub(crate) fn read_cache(db_path: &Path, item_key: &str) -> Option<CacheEntry> {
    // 默认路径复用进程级共享连接；测试注入的临时路径仍按需打开。
    let (cached_at, payload) = crate::db::with_connection(db_path, |conn| {
        crate::db::cache_read_at(conn, MODULE_ITEM_CHAMPIONS, item_key)
    })
    .ok()??;
    Some(CacheEntry { cached_at, payload })
}

pub(crate) fn write_cache(
    db_path: &Path,
    item_key: &str,
    payload: &Value,
    cached_at: &str,
) -> Result<(), String> {
    crate::db::with_connection(db_path, |conn| {
        crate::db::cache_write_at(conn, MODULE_ITEM_CHAMPIONS, item_key, payload, cached_at)
    })?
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
    item_key: &str,
    label: &str,
    fetch: Fut,
) -> Result<Value, String>
where
    Fut: Future<Output = Result<Value, String>>,
{
    match fetch.await {
        Ok(payload) => {
            let now = now_iso();
            let cached_at = match write_cache(db_path, item_key, &payload, &now) {
                Ok(()) => Some(now),
                Err(_) => None,
            };
            Ok(attach_cache(payload, false, cached_at.as_deref()))
        }
        Err(reason) => {
            if let Some(entry) = read_cache(db_path, item_key) {
                return Ok(attach_cache(entry.payload, true, Some(&entry.cached_at)));
            }
            Err(format!("{label}失败且无可用缓存: {reason}"))
        }
    }
}

pub(crate) async fn load_item_champions_at(
    db_path: &Path,
    item_key: &str,
) -> Result<Value, String> {
    fetch_with_cache(db_path, item_key, "抓取装备适配英雄", async {
        let champions = fetch_item_champions(item_key).await?;
        Ok(build_payload(item_key, champions, &now_iso()))
    })
    .await
}
