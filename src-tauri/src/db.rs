//! SQLite 持久化层（用户设置 / op.gg 缓存 / 收藏）。
//!
//! 数据库位置：`%LOCALAPPDATA%\tft-overlay\tft.db`
//! （取不到 `LOCALAPPDATA` 时退回 `%APPDATA%`，再取不到则退回当前目录下的 `tft-overlay`）。
//! 默认路径使用进程级共享连接（`Mutex<Connection>` 串行化访问，WAL + busy_timeout 保留），
//! PRAGMA 与建表初始化只在首次打开时执行一次；`open_at` 仍可为指定路径打开独立连接
//! （测试注入临时目录等场景）。
//! 旧 JSON 文件（`favorites.json`、`cache/*.json`）保持原样：不迁移、不删除。

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

pub(crate) const APP_DIR_NAME: &str = "tft-overlay";
pub(crate) const DB_FILE_NAME: &str = "tft.db";

fn non_empty_path(value: OsString) -> Option<PathBuf> {
    if value.is_empty() {
        None
    } else {
        Some(PathBuf::from(value))
    }
}

/// 纯函数形式的数据库路径解析，便于单元测试注入目录而不触碰真实环境变量。
pub(crate) fn resolve_db_path(
    local_app_data: Option<OsString>,
    app_data: Option<OsString>,
    fallback_dir: &Path,
) -> PathBuf {
    let base = local_app_data
        .and_then(non_empty_path)
        .or_else(|| app_data.and_then(non_empty_path))
        .unwrap_or_else(|| fallback_dir.to_path_buf());
    base.join(APP_DIR_NAME).join(DB_FILE_NAME)
}

pub(crate) fn db_path() -> PathBuf {
    let local_app_data = std::env::var_os("LOCALAPPDATA");
    let app_data = std::env::var_os("APPDATA");
    let fallback_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    resolve_db_path(local_app_data, app_data, &fallback_dir)
}

/// 打开（必要时创建）数据库并确保表结构存在；每次调用一个独立连接。
pub(crate) fn open_at(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("创建数据库目录失败 ({}): {err}", parent.display()))?;
        }
    }
    let conn = Connection::open(path)
        .map_err(|err| format!("打开数据库失败 ({}): {err}", path.display()))?;
    conn.busy_timeout(Duration::from_secs(5))
        .map_err(|err| format!("配置数据库超时失败 ({}): {err}", path.display()))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;",
    )
    .map_err(|err| format!("配置数据库失败 ({}): {err}", path.display()))?;
    init_schema(&conn)?;
    Ok(conn)
}

/// 建表（幂等）。
pub(crate) fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS settings (
             key   TEXT PRIMARY KEY,
             value TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS opgg_cache (
             module    TEXT NOT NULL,
             cache_key TEXT NOT NULL,
             payload   TEXT NOT NULL,
             cached_at TEXT NOT NULL,
             PRIMARY KEY (module, cache_key)
         );
         CREATE TABLE IF NOT EXISTS favorites (
             comp_id  TEXT PRIMARY KEY,
             payload  TEXT NOT NULL,
             saved_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS simulator_plans (
             id         TEXT PRIMARY KEY,
             name       TEXT NOT NULL,
             payload    TEXT NOT NULL,
             updated_at TEXT NOT NULL
         );",
    )
    .map_err(|err| format!("初始化数据库表失败: {err}"))
}

// ---------------------------------------------------------------------------
// 进程级共享连接（默认数据库路径）
// ---------------------------------------------------------------------------

/// 进程级共享连接（默认数据库路径）。
///
/// `rusqlite::Connection` 非 `Sync`，用 `Mutex` 串行化访问；`OnceLock` + 初始化锁
/// 保证 PRAGMA 与建表只在首次成功打开时执行一次，之后的读写复用同一连接。
pub(crate) struct DbHandle {
    path: PathBuf,
    conn: OnceLock<Mutex<Connection>>,
    init: Mutex<()>,
    opened: AtomicUsize,
}

impl DbHandle {
    fn new(path: PathBuf) -> Self {
        Self {
            path,
            conn: OnceLock::new(),
            init: Mutex::new(()),
            opened: AtomicUsize::new(0),
        }
    }

    /// 取共享连接；首次调用时打开数据库并完成 PRAGMA + 建表。
    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        if self.conn.get().is_none() {
            // 初始化锁保证并发首访也只打开一次；锁中毒时继续使用内部值。
            let _init = self
                .init
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if self.conn.get().is_none() {
                let conn = open_at(&self.path)?;
                self.opened.fetch_add(1, Ordering::SeqCst);
                let _ = self.conn.set(Mutex::new(conn));
            }
        }
        let conn = self.conn.get().expect("connection initialized above");
        Ok(conn.lock().unwrap_or_else(|poisoned| poisoned.into_inner()))
    }
}

static SHARED_DB: OnceLock<DbHandle> = OnceLock::new();

fn shared_db() -> &'static DbHandle {
    SHARED_DB.get_or_init(|| DbHandle::new(db_path()))
}

/// 指定路径是否就是默认数据库路径（是则复用共享连接）。
fn uses_shared(path: &Path) -> bool {
    path == db_path().as_path()
}

/// 在默认数据库的共享连接上执行一次读写。
pub(crate) fn with_shared<T>(f: impl FnOnce(&Connection) -> T) -> Result<T, String> {
    let conn = shared_db().connection()?;
    Ok(f(&conn))
}

/// 在指定路径上执行一次读写：默认路径复用共享连接，其它路径（测试注入）按需打开独立连接。
pub(crate) fn with_connection<T>(
    path: &Path,
    f: impl FnOnce(&Connection) -> T,
) -> Result<T, String> {
    if uses_shared(path) {
        with_shared(f)
    } else {
        let conn = open_at(path)?;
        Ok(f(&conn))
    }
}

// ---------------------------------------------------------------------------
// 用户设置（settings 表）
// ---------------------------------------------------------------------------

pub(crate) fn settings_get_at(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
        row.get(0)
    })
    .optional()
    .map_err(|err| format!("读取设置失败 (key={key}): {err}"))
}

pub(crate) fn settings_set_at(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map(|_| ())
    .map_err(|err| format!("写入设置失败 (key={key}): {err}"))
}

/// 读取一项用户设置；未设置时返回 `null`。
#[tauri::command]
pub fn settings_get(key: String) -> Result<Option<String>, String> {
    with_shared(|conn| settings_get_at(conn, &key))?
}

/// 写入/覆盖一项用户设置。
#[tauri::command]
pub fn settings_set(key: String, value: String) -> Result<(), String> {
    with_shared(|conn| settings_set_at(conn, &key, &value))?
}

// ---------------------------------------------------------------------------
// op.gg 缓存（opgg_cache 表，供 opgg 与 opgg_mcp 两个模块共用）
// ---------------------------------------------------------------------------

/// 读取一条缓存，返回 `(cachedAt, payload)`；空时间戳 / 非法 JSON / 非对象 payload 视为未命中。
pub(crate) fn cache_read_at(conn: &Connection, module: &str, key: &str) -> Option<(String, Value)> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT cached_at, payload FROM opgg_cache WHERE module = ?1 AND cache_key = ?2",
            params![module, key],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .ok()?;
    let (cached_at, payload) = row?;
    if cached_at.is_empty() {
        return None;
    }
    let payload: Value = serde_json::from_str(&payload).ok()?;
    payload.is_object().then_some((cached_at, payload))
}

/// 写入/覆盖一条缓存（同一 module + key 只保留最新一次成功结果）。
pub(crate) fn cache_write_at(
    conn: &Connection,
    module: &str,
    key: &str,
    payload: &Value,
    cached_at: &str,
) -> Result<(), String> {
    let text =
        serde_json::to_string(payload).map_err(|err| format!("序列化缓存数据失败: {err}"))?;
    conn.execute(
        "INSERT INTO opgg_cache (module, cache_key, payload, cached_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(module, cache_key) DO UPDATE SET
             payload = excluded.payload,
             cached_at = excluded.cached_at",
        params![module, key, text, cached_at],
    )
    .map(|_| ())
    .map_err(|err| format!("写入缓存失败 (module={module}): {err}"))
}

/// 删除同一 module 下除 keep_key 之外的旧缓存行。
pub(crate) fn cache_delete_module_except(
    conn: &Connection,
    module: &str,
    keep_key: &str,
) -> Result<usize, String> {
    conn.execute(
        "DELETE FROM opgg_cache WHERE module = ?1 AND cache_key != ?2",
        params![module, keep_key],
    )
    .map_err(|err| format!("清理旧缓存失败 (module={module}): {err}"))
}

/// 删除同 deckId 的旧 comp detail 缓存行（保留 keep_key）。
pub(crate) fn cache_delete_comp_detail_same_deck_except(
    conn: &Connection,
    module: &str,
    keep_key: &str,
    deck_id: &str,
) -> Result<usize, String> {
    if deck_id.trim().is_empty() {
        return Ok(0);
    }
    let suffix = format!(":{deck_id}");
    conn.execute(
        "DELETE FROM opgg_cache
         WHERE module = ?1 AND cache_key != ?2 AND cache_key LIKE ('%' || ?3)",
        params![module, keep_key, suffix],
    )
    .map_err(|err| format!("清理旧阵容详情缓存失败 (deckId={deck_id}): {err}"))
}

#[cfg(test)]
mod tests;
