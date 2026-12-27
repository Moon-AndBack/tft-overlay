use std::sync::{Mutex, MutexGuard};

use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

static SIMULATOR_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SimulatorPlanRecord {
    pub id: String,
    pub name: String,
    pub payload: Value,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulatorPlanSaveInput {
    pub id: Option<String>,
    pub name: String,
    pub payload: Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulatorPlanRenameInput {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulatorPlanDeleteInput {
    pub id: String,
}

fn lock_plans() -> MutexGuard<'static, ()> {
    SIMULATOR_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn with_plans_db<T>(f: impl FnOnce(&Connection) -> Result<T, String>) -> Result<T, String> {
    let _guard = lock_plans();
    crate::db::with_shared(f)?
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn normalize_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("方案名称不能为空".to_string());
    }
    Ok(trimmed.to_string())
}

fn normalize_id(id: &str) -> Result<String, String> {
    let trimmed = id.trim();
    if trimmed.is_empty() {
        return Err("方案 id 不能为空".to_string());
    }
    Ok(trimmed.to_string())
}

fn generate_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!(
        "sp-{}-{}-{n}",
        Utc::now().timestamp_millis(),
        std::process::id()
    )
}

fn list_plans_at(conn: &Connection) -> Result<Vec<SimulatorPlanRecord>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, payload, updated_at FROM simulator_plans
             ORDER BY updated_at DESC, rowid DESC",
        )
        .map_err(|err| format!("读取模拟方案失败: {err}"))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            ))
        })
        .map_err(|err| format!("读取模拟方案失败: {err}"))?;

    let mut out = Vec::new();
    for row in rows {
        let Ok((id, name, payload, updated_at)) = row else {
            continue;
        };
        let Ok(payload) = serde_json::from_str::<Value>(&payload) else {
            continue;
        };
        if id.trim().is_empty() || name.trim().is_empty() || updated_at.trim().is_empty() {
            continue;
        }
        out.push(SimulatorPlanRecord {
            id,
            name,
            payload,
            updated_at,
        });
    }
    Ok(out)
}

fn save_plan_at(
    conn: &Connection,
    input: SimulatorPlanSaveInput,
    updated_at: &str,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    let name = normalize_name(&input.name)?;
    let id = match input.id.as_deref() {
        Some(raw) if !raw.trim().is_empty() => normalize_id(raw)?,
        _ => generate_id(),
    };
    let payload = serde_json::to_string(&input.payload)
        .map_err(|err| format!("序列化模拟方案失败: {err}"))?;
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM simulator_plans WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|err| format!("查询模拟方案失败: {err}"))?;

    if exists.is_some() {
        conn.execute(
            "UPDATE simulator_plans SET name = ?2, payload = ?3, updated_at = ?4 WHERE id = ?1",
            params![id, name, payload, updated_at],
        )
        .map_err(|err| format!("保存模拟方案失败 (id={id}): {err}"))?;
    } else {
        conn.execute(
            "INSERT INTO simulator_plans (id, name, payload, updated_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, name, payload, updated_at],
        )
        .map_err(|err| format!("保存模拟方案失败 (id={id}): {err}"))?;
    }
    list_plans_at(conn)
}

fn rename_plan_at(
    conn: &Connection,
    input: SimulatorPlanRenameInput,
    updated_at: &str,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    let id = normalize_id(&input.id)?;
    let name = normalize_name(&input.name)?;
    let changed = conn
        .execute(
            "UPDATE simulator_plans SET name = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, name, updated_at],
        )
        .map_err(|err| format!("重命名模拟方案失败 (id={id}): {err}"))?;
    if changed == 0 {
        return Err(format!("模拟方案不存在 (id={id})"));
    }
    list_plans_at(conn)
}

fn delete_plan_at(
    conn: &Connection,
    input: SimulatorPlanDeleteInput,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    let id = normalize_id(&input.id)?;
    conn.execute("DELETE FROM simulator_plans WHERE id = ?1", params![id])
        .map_err(|err| format!("删除模拟方案失败 (id={id}): {err}"))?;
    list_plans_at(conn)
}

#[tauri::command]
pub fn simulator_plan_list() -> Result<Vec<SimulatorPlanRecord>, String> {
    with_plans_db(|conn| list_plans_at(conn))
}

#[tauri::command]
pub fn simulator_plan_save(
    input: SimulatorPlanSaveInput,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    with_plans_db(|conn| save_plan_at(conn, input, &now_iso()))
}

#[tauri::command]
pub fn simulator_plan_rename(
    input: SimulatorPlanRenameInput,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    with_plans_db(|conn| rename_plan_at(conn, input, &now_iso()))
}

#[tauri::command]
pub fn simulator_plan_delete(
    input: SimulatorPlanDeleteInput,
) -> Result<Vec<SimulatorPlanRecord>, String> {
    with_plans_db(|conn| delete_plan_at(conn, input))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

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
                "tft-overlay-sim-test-{}-{tag}-{nanos}",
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

    fn sample_payload(name: &str) -> Value {
        json!({
            "version": 1,
            "board": [{ "cell": "0-0", "champion": name, "items": [] }]
        })
    }

    #[test]
    fn save_list_rename_delete_round_trip() {
        let dir = TempDir::new("crud");
        let conn = dir.open_db();

        let saved = save_plan_at(
            &conn,
            SimulatorPlanSaveInput {
                id: None,
                name: "  方案一  ".to_string(),
                payload: sample_payload("A"),
            },
            "2026-12-20T10:00:00.000Z",
        )
        .unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].name, "方案一");
        assert_eq!(saved[0].payload, sample_payload("A"));
        assert!(saved[0].id.starts_with("sp-"));

        let id = saved[0].id.clone();
        let renamed = rename_plan_at(
            &conn,
            SimulatorPlanRenameInput {
                id: id.clone(),
                name: "改名后".to_string(),
            },
            "2026-12-20T10:01:00.000Z",
        )
        .unwrap();
        assert_eq!(renamed.len(), 1);
        assert_eq!(renamed[0].id, id);
        assert_eq!(renamed[0].name, "改名后");
        assert_eq!(renamed[0].updated_at, "2026-12-20T10:01:00.000Z");

        let listed = list_plans_at(&conn).unwrap();
        assert_eq!(listed, renamed);

        let after_delete =
            delete_plan_at(&conn, SimulatorPlanDeleteInput { id: id.clone() }).unwrap();
        assert!(after_delete.is_empty());
        assert!(list_plans_at(&conn).unwrap().is_empty());
    }

    #[test]
    fn save_with_existing_id_updates_and_orders_by_updated_at() {
        let dir = TempDir::new("update-order");
        let conn = dir.open_db();

        let first = save_plan_at(
            &conn,
            SimulatorPlanSaveInput {
                id: Some("plan-a".to_string()),
                name: "A".to_string(),
                payload: sample_payload("A"),
            },
            "2026-12-20T10:00:00.000Z",
        )
        .unwrap();
        assert_eq!(first[0].id, "plan-a");

        let second = save_plan_at(
            &conn,
            SimulatorPlanSaveInput {
                id: Some("plan-b".to_string()),
                name: "B".to_string(),
                payload: sample_payload("B"),
            },
            "2026-12-20T10:01:00.000Z",
        )
        .unwrap();
        assert_eq!(second.len(), 2);
        assert_eq!(second[0].id, "plan-b");
        assert_eq!(second[1].id, "plan-a");

        let updated = save_plan_at(
            &conn,
            SimulatorPlanSaveInput {
                id: Some("plan-a".to_string()),
                name: "A2".to_string(),
                payload: sample_payload("A2"),
            },
            "2026-12-20T10:02:00.000Z",
        )
        .unwrap();
        assert_eq!(updated.len(), 2);
        assert_eq!(updated[0].id, "plan-a");
        assert_eq!(updated[0].name, "A2");
        assert_eq!(updated[0].payload, sample_payload("A2"));
        assert_eq!(updated[1].id, "plan-b");
    }

    #[test]
    fn empty_name_is_rejected() {
        let dir = TempDir::new("empty-name");
        let conn = dir.open_db();
        let err = save_plan_at(
            &conn,
            SimulatorPlanSaveInput {
                id: None,
                name: "   ".to_string(),
                payload: json!({}),
            },
            "2026-12-20T10:00:00.000Z",
        )
        .unwrap_err();
        assert!(err.contains("不能为空"));
        assert!(list_plans_at(&conn).unwrap().is_empty());
    }

    #[test]
    fn rename_missing_returns_error() {
        let dir = TempDir::new("rename-missing");
        let conn = dir.open_db();
        let err = rename_plan_at(
            &conn,
            SimulatorPlanRenameInput {
                id: "missing".to_string(),
                name: "X".to_string(),
            },
            "2026-12-20T10:00:00.000Z",
        )
        .unwrap_err();
        assert!(err.contains("不存在"));
    }

    #[test]
    fn delete_missing_is_noop_for_list() {
        let dir = TempDir::new("delete-missing");
        let conn = dir.open_db();
        let out = delete_plan_at(
            &conn,
            SimulatorPlanDeleteInput {
                id: "missing".to_string(),
            },
        )
        .unwrap();
        assert!(out.is_empty());
    }

    #[test]
    fn concurrent_saves_persist_both_rows() {
        let dir = TempDir::new("concurrent");
        let db_path = dir.path.join(crate::db::DB_FILE_NAME);
        crate::db::open_at(&db_path).expect("init db");

        let mut handles = Vec::new();
        for i in 0..2 {
            let p = db_path.clone();
            handles.push(std::thread::spawn(move || {
                let conn = crate::db::open_at(&p).expect("open db");
                save_plan_at(
                    &conn,
                    SimulatorPlanSaveInput {
                        id: None,
                        name: format!("并发方案{i}"),
                        payload: json!({"i": i}),
                    },
                    &format!("2026-12-20T10:00:0{i}.000Z"),
                )
                .expect("save")
            }));
        }
        for h in handles {
            let _ = h.join().unwrap();
        }

        let conn = crate::db::open_at(&db_path).expect("open db");
        let list = list_plans_at(&conn).unwrap();
        assert_eq!(list.len(), 2);
        let names: Vec<_> = list.iter().map(|r| r.name.as_str()).collect();
        assert!(names.contains(&"并发方案0"));
        assert!(names.contains(&"并发方案1"));
    }
}
