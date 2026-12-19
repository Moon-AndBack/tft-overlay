use super::*;
use serde_json::json;
use std::sync::atomic::Ordering;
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
            "tft-overlay-db-test-{}-{tag}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&path).expect("create temp dir");
        Self { path }
    }

    fn db_path(&self) -> PathBuf {
        self.path.join(DB_FILE_NAME)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[test]
fn resolve_db_path_prefers_local_then_roaming_then_cwd() {
    let expected_local = PathBuf::from("local-base")
        .join("tft-overlay")
        .join("tft.db");
    assert_eq!(
        resolve_db_path(
            Some(OsString::from("local-base")),
            Some(OsString::from("roaming-base")),
            Path::new("cwd"),
        ),
        expected_local
    );

    let expected_roaming = PathBuf::from("roaming-base")
        .join("tft-overlay")
        .join("tft.db");
    assert_eq!(
        resolve_db_path(None, Some(OsString::from("roaming-base")), Path::new("cwd")),
        expected_roaming
    );
    // 空字符串环境变量视同缺失。
    assert_eq!(
        resolve_db_path(
            Some(OsString::new()),
            Some(OsString::from("roaming-base")),
            Path::new("cwd"),
        ),
        expected_roaming
    );

    let expected_cwd = PathBuf::from("cwd").join("tft-overlay").join("tft.db");
    assert_eq!(resolve_db_path(None, None, Path::new("cwd")), expected_cwd);
    assert_eq!(
        resolve_db_path(
            Some(OsString::new()),
            Some(OsString::new()),
            Path::new("cwd")
        ),
        expected_cwd
    );
}

#[test]
fn open_at_creates_file_and_all_tables() {
    let dir = TempDir::new("schema");
    let path = dir.db_path();
    let conn = open_at(&path).expect("open db");
    assert!(path.exists());

    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .unwrap();
    let tables: Vec<String> = stmt
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    for expected in ["favorites", "opgg_cache", "settings"] {
        assert!(tables.contains(&expected.to_string()), "tables={tables:?}");
    }

    // 幂等：重复打开同一路径不报错。
    drop(stmt);
    drop(conn);
    open_at(&path).expect("reopen db");
}

#[test]
fn settings_get_set_roundtrip_and_overwrite() {
    let dir = TempDir::new("settings");
    let conn = open_at(&dir.db_path()).unwrap();

    assert_eq!(settings_get_at(&conn, "theme").unwrap(), None);
    settings_set_at(&conn, "theme", "dark").unwrap();
    assert_eq!(
        settings_get_at(&conn, "theme").unwrap(),
        Some("dark".to_string())
    );

    // 覆盖写入，不产生第二行；空字符串也按原样保存。
    settings_set_at(&conn, "theme", "light").unwrap();
    settings_set_at(&conn, "empty", "").unwrap();
    assert_eq!(
        settings_get_at(&conn, "theme").unwrap(),
        Some("light".to_string())
    );
    assert_eq!(
        settings_get_at(&conn, "empty").unwrap(),
        Some(String::new())
    );
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 2);

    // 不同 key 相互独立，未知 key 为 None。
    assert_eq!(settings_get_at(&conn, "missing").unwrap(), None);
}

#[test]
fn cache_write_read_hit_miss_and_corrupt_rows() {
    let dir = TempDir::new("cache");
    let conn = open_at(&dir.db_path()).unwrap();
    let payload = json!({"comps": [{"id": "c1"}], "meta": {"patch": "19.2"}});

    // 未命中
    assert!(cache_read_at(&conn, "comps", "comps:global:PLATINUM+:72").is_none());

    // 命中：payload 与 cachedAt 原样返回
    cache_write_at(
        &conn,
        "comps",
        "comps:global:PLATINUM+:72",
        &payload,
        "2026-12-19T08:00:00.000Z",
    )
    .unwrap();
    let (cached_at, read) =
        cache_read_at(&conn, "comps", "comps:global:PLATINUM+:72").expect("should hit cache");
    assert_eq!(cached_at, "2026-12-19T08:00:00.000Z");
    assert_eq!(read, payload);

    // 不同 module / key 不串用
    assert!(cache_read_at(&conn, "champions", "comps:global:PLATINUM+:72").is_none());
    assert!(cache_read_at(&conn, "comps", "comps:kr:PLATINUM+:72").is_none());

    // 覆盖写：同一 (module, key) 只有一行，读到最新值
    cache_write_at(
        &conn,
        "comps",
        "comps:global:PLATINUM+:72",
        &json!({"comps": []}),
        "2026-12-19T09:00:00.000Z",
    )
    .unwrap();
    let (cached_at2, read2) = cache_read_at(&conn, "comps", "comps:global:PLATINUM+:72").unwrap();
    assert_eq!(cached_at2, "2026-12-19T09:00:00.000Z");
    assert_eq!(read2, json!({"comps": []}));

    // 脏数据（非法 JSON / 空时间戳 / 非对象 payload）按未命中处理，不崩溃
    for (payload_text, cached_at) in [
        ("{ not json", "2026-12-19T08:00:00.000Z"),
        (r#"{"augments":[]}"#, ""),
        ("[]", "2026-12-19T08:00:00.000Z"),
        ("\"oops\"", "2026-12-19T08:00:00.000Z"),
    ] {
        conn.execute(
            "INSERT OR REPLACE INTO opgg_cache (module, cache_key, payload, cached_at)
             VALUES ('augments', 'augments', ?1, ?2)",
            params![payload_text, cached_at],
        )
        .unwrap();
        assert!(cache_read_at(&conn, "augments", "augments").is_none());
    }
}

#[test]
fn concurrent_writers_on_same_database_do_not_lose_updates() {
    let dir = TempDir::new("concurrency");
    let path = dir.db_path();
    // 先初始化表结构，避免多个线程同时首次建表。
    open_at(&path).unwrap();

    let threads: Vec<_> = (0..8)
        .map(|t| {
            let path = path.clone();
            std::thread::spawn(move || {
                let conn = open_at(&path).unwrap();
                for i in 0..10 {
                    settings_set_at(&conn, &format!("key-{t}-{i}"), &format!("v-{i}")).unwrap();
                    cache_write_at(
                        &conn,
                        "comps",
                        &format!("comps:{t}:{i}"),
                        &json!({"t": t, "i": i}),
                        "2026-12-19T08:00:00.000Z",
                    )
                    .unwrap();
                }
            })
        })
        .collect();
    for thread in threads {
        thread.join().expect("writer thread panicked");
    }

    let conn = open_at(&path).unwrap();
    let settings: i64 = conn
        .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
        .unwrap();
    let cached: i64 = conn
        .query_row("SELECT COUNT(*) FROM opgg_cache", [], |row| row.get(0))
        .unwrap();
    assert_eq!(settings, 80);
    assert_eq!(cached, 80);
    assert_eq!(
        settings_get_at(&conn, "key-7-9").unwrap(),
        Some("v-9".to_string())
    );
}

#[test]
fn shared_handle_opens_once_and_reuses_the_connection() {
    let dir = TempDir::new("shared-once");
    let handle = DbHandle::new(dir.db_path());

    // 多次取连接：写入在后续读取中立即可见（同一连接、同一进程）。
    for i in 0..5 {
        let conn = handle.connection().unwrap();
        settings_set_at(&conn, &format!("k{i}"), &format!("v{i}")).unwrap();
    }
    for i in 0..5 {
        let conn = handle.connection().unwrap();
        assert_eq!(
            settings_get_at(&conn, &format!("k{i}")).unwrap(),
            Some(format!("v{i}"))
        );
    }

    // PRAGMA + 建表初始化只执行一次：底层连接只打开过一次。
    assert_eq!(handle.opened.load(Ordering::SeqCst), 1);
}

#[test]
fn shared_handle_concurrent_access_keeps_every_write() {
    let dir = TempDir::new("shared-concurrent");
    let handle = DbHandle::new(dir.db_path());

    let shared = &handle;
    std::thread::scope(|scope| {
        for t in 0..8 {
            scope.spawn(move || {
                for i in 0..10 {
                    let conn = shared.connection().expect("shared connection");
                    settings_set_at(&conn, &format!("key-{t}-{i}"), &format!("v-{i}")).unwrap();
                    cache_write_at(
                        &conn,
                        "comps",
                        &format!("comps:{t}:{i}"),
                        &json!({"t": t, "i": i}),
                        "2026-12-19T08:00:00.000Z",
                    )
                    .unwrap();
                }
            });
        }
    });

    let conn = handle.connection().unwrap();
    let settings: i64 = conn
        .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
        .unwrap();
    let cached: i64 = conn
        .query_row("SELECT COUNT(*) FROM opgg_cache", [], |row| row.get(0))
        .unwrap();
    assert_eq!(settings, 80);
    assert_eq!(cached, 80);
    assert_eq!(
        settings_get_at(&conn, "key-7-9").unwrap(),
        Some("v-9".to_string())
    );
    assert_eq!(handle.opened.load(Ordering::SeqCst), 1);
}

#[test]
fn shared_handle_recovers_from_poisoned_lock() {
    let dir = TempDir::new("shared-poison");
    let handle = DbHandle::new(dir.db_path());

    let joined = std::thread::scope(|scope| {
        scope
            .spawn(|| {
                let _conn = handle.connection().unwrap();
                panic!("故意在持锁时 panic，验证锁中毒后的恢复");
            })
            .join()
    });
    assert!(joined.is_err());

    // 中毒的锁不 panic，后续读写照常可用。
    let conn = handle.connection().expect("poisoned lock should recover");
    settings_set_at(&conn, "after-poison", "ok").unwrap();
    assert_eq!(
        settings_get_at(&conn, "after-poison").unwrap(),
        Some("ok".to_string())
    );
}

#[test]
fn with_connection_on_custom_path_keeps_data_between_calls() {
    let dir = TempDir::new("with-connection");
    let path = dir.db_path();

    // 非默认路径：每次调用独立连接，但数据落盘后可再次读到。
    with_connection(&path, |conn| settings_set_at(conn, "k", "v"))
        .unwrap()
        .unwrap();
    assert_eq!(
        with_connection(&path, |conn| settings_get_at(conn, "k"))
            .unwrap()
            .unwrap(),
        Some("v".to_string())
    );

    // 默认路径走共享连接，其它路径不走。
    assert!(uses_shared(&db_path()));
    assert!(!uses_shared(&path));
}
