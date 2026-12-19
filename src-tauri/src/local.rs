//! 收藏（favorites）持久化。
//!
//! 存储位置：`%LOCALAPPDATA%\tft-overlay\tft.db` 的 `favorites` 表
//! （取不到 `LOCALAPPDATA` 时退回 `%APPDATA%`，再取不到则退回当前目录下的 `tft-overlay`）。
//! `payload` 为阵容快照 JSON，`saved_at` 为 ISO-8601 UTC；列表按 `savedAt` 从新到旧返回。
//! 旧 `favorites.json` 保持原样：不迁移、不删除。

use std::sync::{Mutex, MutexGuard};

use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// 串行化收藏的读改写操作，避免并发 invoke 时丢失更新或列表顺序错乱。
static FAVORITES_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct FavoriteEntry {
    comp: Value,
    saved_at: String,
}

fn lock_favorites() -> MutexGuard<'static, ()> {
    FAVORITES_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// 仅接受对象中非空字符串形式的 `comp.id`。
fn comp_id(comp: &Value) -> Option<&str> {
    comp.get("id")
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty())
}

fn with_favorites_db<T>(f: impl FnOnce(&Connection) -> Result<T, String>) -> Result<T, String> {
    let _guard = lock_favorites();
    // 复用进程级共享连接；收藏锁保证读改写（save/remove + list）不被其它收藏操作打断。
    crate::db::with_shared(f)?
}

/// 读取收藏条目（最新在前）；损坏的行（非法 JSON、空 savedAt、id 不一致）跳过。
fn list_favorites_at(conn: &Connection) -> Result<Vec<FavoriteEntry>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT comp_id, payload, saved_at FROM favorites
             ORDER BY saved_at DESC, rowid DESC",
        )
        .map_err(|err| format!("读取收藏失败: {err}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(|err| format!("读取收藏失败: {err}"))?;
    let mut entries = Vec::new();
    for row in rows {
        let Ok((id, payload, saved_at)) = row else {
            continue;
        };
        let Ok(comp) = serde_json::from_str::<Value>(&payload) else {
            continue;
        };
        if saved_at.is_empty() || comp_id(&comp) != Some(id.as_str()) {
            continue;
        }
        entries.push(FavoriteEntry { comp, saved_at });
    }
    Ok(entries)
}

/// 按 `comp.id` upsert：覆盖旧快照并刷新 `savedAt`。
fn save_favorite_at(
    conn: &Connection,
    comp: Value,
    saved_at: &str,
) -> Result<Vec<FavoriteEntry>, String> {
    let id = comp_id(&comp)
        .ok_or_else(|| "comp.id 必须是非空字符串".to_string())?
        .to_owned();
    let payload =
        serde_json::to_string(&comp).map_err(|err| format!("序列化收藏数据失败: {err}"))?;
    conn.execute(
        "INSERT INTO favorites (comp_id, payload, saved_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(comp_id) DO UPDATE SET
             payload = excluded.payload,
             saved_at = excluded.saved_at",
        params![id, payload, saved_at],
    )
    .map_err(|err| format!("保存收藏失败 (id={id}): {err}"))?;
    list_favorites_at(conn)
}

/// 删除指定 id；id 不存在时视为无操作，直接返回当前列表。
fn remove_favorite_at(conn: &Connection, id: &str) -> Result<Vec<FavoriteEntry>, String> {
    conn.execute("DELETE FROM favorites WHERE comp_id = ?1", [id])
        .map_err(|err| format!("删除收藏失败 (id={id}): {err}"))?;
    list_favorites_at(conn)
}

fn favorites_value(entries: &[FavoriteEntry]) -> Value {
    json!({ "favorites": entries })
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// 列出全部收藏：`{ favorites: [{ comp, savedAt }] }`。
#[tauri::command]
pub fn favorites_list() -> Result<Value, String> {
    with_favorites_db(|conn| Ok(favorites_value(&list_favorites_at(conn)?)))
}

/// 保存/更新单个阵容快照：`favorites_save(comp)`，返回最新全量列表（按最新在前排序）。
#[tauri::command]
pub fn favorites_save(comp: Value) -> Result<Value, String> {
    with_favorites_db(|conn| Ok(favorites_value(&save_favorite_at(conn, comp, &now_iso())?)))
}

/// 删除收藏：`favorites_remove(id)`，返回最新全量列表；id 不存在时不报错。
#[tauri::command]
pub fn favorites_remove(id: String) -> Result<Value, String> {
    with_favorites_db(|conn| Ok(favorites_value(&remove_favorite_at(conn, &id)?)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    /// 测试用临时目录，Drop 时清理，绝不触碰真实 LOCALAPPDATA。
    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(tag: &str) -> Self {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("system clock before unix epoch")
                .as_nanos();
            let path = std::env::temp_dir().join(format!(
                "tft-overlay-local-test-{}-{tag}-{nanos}",
                std::process::id()
            ));
            fs::create_dir_all(&path).expect("create temp dir");
            Self { path }
        }

        fn open_db(&self) -> Connection {
            crate::db::open_at(&self.path.join(crate::db::DB_FILE_NAME)).expect("open temp db")
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn save_upserts_persists_utf8_chinese_and_orders_newest_first() {
        let dir = TempDir::new("upsert");
        let conn = dir.open_db();

        let comp_a_v1 = json!({
            "id": "comp-a",
            "name": "编舞师 莫德凯撒/梅尔",
            "units": []
        });
        let comp_b = json!({
            "id": "comp-b",
            "name": "主宰 艾希",
            "units": []
        });
        let comp_a_v2 = json!({
            "id": "comp-a",
            "name": "编舞师 莫德凯撒/梅尔（更新）",
            "tier": "S"
        });

        let first = save_favorite_at(&conn, comp_a_v1, "2026-12-17T08:00:00.000Z").unwrap();
        assert_eq!(first.len(), 1);

        // 新增条目排在最前。
        let second = save_favorite_at(&conn, comp_b.clone(), "2026-12-17T08:01:00.000Z").unwrap();
        assert_eq!(second.len(), 2);
        assert_eq!(comp_id(&second[0].comp), Some("comp-b"));
        assert_eq!(comp_id(&second[1].comp), Some("comp-a"));

        // 已存在的 comp.id 覆盖快照、更新 savedAt，并移到最前，不产生重复项。
        let third = save_favorite_at(&conn, comp_a_v2.clone(), "2026-12-17T08:02:00.000Z").unwrap();
        assert_eq!(third.len(), 2);
        assert_eq!(comp_id(&third[0].comp), Some("comp-a"));
        assert_eq!(third[0].saved_at, "2026-12-17T08:02:00.000Z");
        assert_eq!(third[0].comp, comp_a_v2);
        assert_eq!(third[1], second[0]);

        // 内存结果与重新读库结果一致。
        assert_eq!(list_favorites_at(&conn).unwrap(), third);

        // 落库格式：UTF-8 中文不转义，comp 快照完整保存。
        let raw: String = conn
            .query_row(
                "SELECT payload FROM favorites WHERE comp_id = 'comp-a'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(raw.contains("编舞师 莫德凯撒/梅尔（更新）"));

        // 表内只有两行（upsert 而不是追加）。
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM favorites", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn save_rejects_comp_without_valid_id() {
        let dir = TempDir::new("invalid");
        let conn = dir.open_db();

        for bad in [
            json!({ "name": "缺少 id" }),
            json!({ "id": "" }),
            json!({ "id": 123 }),
            json!({ "id": null }),
            json!("not-an-object"),
        ] {
            assert!(save_favorite_at(&conn, bad, "2026-12-17T08:00:00.000Z").is_err());
        }
        assert!(list_favorites_at(&conn).unwrap().is_empty());
    }

    #[test]
    fn remove_deletes_entry_and_unknown_id_is_noop() {
        let dir = TempDir::new("remove");
        let conn = dir.open_db();

        save_favorite_at(
            &conn,
            json!({ "id": "comp-a", "name": "阵容 A" }),
            "2026-12-17T08:00:00.000Z",
        )
        .unwrap();
        let both = save_favorite_at(
            &conn,
            json!({ "id": "comp-b", "name": "阵容 B" }),
            "2026-12-17T08:01:00.000Z",
        )
        .unwrap();
        assert_eq!(both.len(), 2);

        let after_remove = remove_favorite_at(&conn, "comp-b").unwrap();
        assert_eq!(after_remove.len(), 1);
        assert_eq!(comp_id(&after_remove[0].comp), Some("comp-a"));
        assert_eq!(list_favorites_at(&conn).unwrap(), after_remove);

        // 不存在的 id：成功且不改变现有数据。
        let unchanged = remove_favorite_at(&conn, "does-not-exist").unwrap();
        assert_eq!(unchanged, after_remove);
        assert_eq!(list_favorites_at(&conn).unwrap(), after_remove);

        let empty = remove_favorite_at(&conn, "comp-a").unwrap();
        assert!(empty.is_empty());
        assert!(list_favorites_at(&conn).unwrap().is_empty());
    }

    #[test]
    fn returned_envelope_uses_camel_case_saved_at() {
        let entries = vec![FavoriteEntry {
            comp: json!({ "id": "comp-a", "name": "阵容 A" }),
            saved_at: "2026-12-17T08:00:00.000Z".to_string(),
        }];
        let value = favorites_value(&entries);
        assert_eq!(
            value,
            json!({
                "favorites": [
                    {
                        "comp": { "id": "comp-a", "name": "阵容 A" },
                        "savedAt": "2026-12-17T08:00:00.000Z"
                    }
                ]
            })
        );
    }

    #[test]
    fn corrupt_rows_are_skipped_and_next_save_recovers() {
        let dir = TempDir::new("recover");
        let conn = dir.open_db();
        for (id, payload, saved_at) in [
            ("bad-json", "corrupted!", "2026-12-17T08:00:00.000Z"),
            ("empty-time", r#"{"id":"empty-time"}"#, ""),
            (
                "mismatch",
                r#"{"id":"other-id"}"#,
                "2026-12-17T08:00:00.000Z",
            ),
            ("non-object", "\"oops\"", "2026-12-17T08:00:00.000Z"),
        ] {
            conn.execute(
                "INSERT OR REPLACE INTO favorites (comp_id, payload, saved_at) VALUES (?1, ?2, ?3)",
                params![id, payload, saved_at],
            )
            .unwrap();
        }
        assert!(list_favorites_at(&conn).unwrap().is_empty());

        let saved = save_favorite_at(
            &conn,
            json!({ "id": "comp-a", "name": "阵容 A" }),
            "2026-12-17T08:00:00.000Z",
        )
        .unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(list_favorites_at(&conn).unwrap().len(), 1);
    }

    #[test]
    fn now_iso_is_utc_rfc3339_millis() {
        let now = now_iso();
        assert!(now.ends_with('Z'), "now_iso should end with Z: {now}");
        assert!(
            chrono::DateTime::parse_from_rfc3339(&now).is_ok(),
            "now_iso should be valid RFC 3339: {now}"
        );
    }
}
