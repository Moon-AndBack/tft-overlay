use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::params;
use serde_json::{json, Value};

use super::cache::{fetch_with_cache, read_cache};
use super::normalize::build_payload;
use super::*;
/// 测试用临时目录，Drop 时清理，绝不触碰真实缓存目录。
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
            "tft-overlay-opgg-mcp-test-{}-{tag}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&path).expect("create temp dir");
        Self { path }
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}
#[tokio::test]
async fn cache_fallback_returns_cached_payload_with_original_timestamp() {
    let dir = TempDir::new("cache-fallback");
    let db_path = dir.path.join("tft.db");
    let item_key = "DA_InfinityEdge";
    let payload = build_payload(
        item_key,
        vec![json!({
            "characterId": "DA_Jhin19",
            "totalCount": 394836,
            "winCount": 66084,
            "top4Count": 231160,
            "winRate": 0.1674,
            "top4Rate": 0.5855,
            "avgPlacement": 4.03,
        })],
        "2026-12-17T08:00:00.000Z",
    );

    // 1) 首次成功：写缓存，fromCache=false，cachedAt 非空
    let fresh = fetch_with_cache(&db_path, item_key, "抓取装备适配英雄", async {
        Ok::<Value, String>(payload.clone())
    })
    .await
    .unwrap();
    assert_eq!(fresh["cache"]["fromCache"], json!(false));
    let cached_at = fresh["cache"]["cachedAt"]
        .as_str()
        .expect("直连成功后 cachedAt 应非空")
        .to_string();
    assert!(chrono::DateTime::parse_from_rfc3339(&cached_at).is_ok());
    assert_eq!(fresh["itemKey"], json!(item_key));
    assert_eq!(fresh["champions"], payload["champions"]);
    assert_eq!(fresh["meta"], payload["meta"]);

    // 缓存写入 SQLite（payload 不含 cache），可被 read_cache 命中
    let cached = read_cache(&db_path, item_key).expect("缓存应已写入");
    assert_eq!(cached.cached_at, cached_at);
    assert!(cached.payload.get("cache").is_none());
    assert_eq!(cached.payload, payload);

    // 2) 抓取失败：回退缓存的 payload 与原 cachedAt，fromCache=true
    let fallback = fetch_with_cache(&db_path, item_key, "抓取装备适配英雄", async {
        Err::<Value, String>("MCP 返回 HTTP 503".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback["cache"]["fromCache"], json!(true));
    assert_eq!(fallback["cache"]["cachedAt"], json!(cached_at));
    assert_eq!(fallback["itemKey"], json!(item_key));
    assert_eq!(fallback["champions"], payload["champions"]);
    assert_eq!(fallback["meta"], payload["meta"]);

    // 3) 其他 itemKey 没有缓存 → Err，不误用其他 key 的缓存
    let err = fetch_with_cache(&db_path, "DA_Other", "抓取装备适配英雄", async {
        Err::<Value, String>("MCP 返回 HTTP 503".to_string())
    })
    .await
    .unwrap_err();
    assert!(
        err.contains("抓取装备适配英雄失败且无可用缓存"),
        "unexpected: {err}"
    );
    assert!(err.contains("MCP 返回 HTTP 503"));

    // 4) 新一次成功覆盖缓存；回退取到最新 payload 与对应 cachedAt
    let payload2 = build_payload(item_key, vec![], "2026-12-17T09:00:00.000Z");
    let fresh2 = fetch_with_cache(&db_path, item_key, "抓取装备适配英雄", async {
        Ok::<Value, String>(payload2.clone())
    })
    .await
    .unwrap();
    assert_eq!(fresh2["cache"]["fromCache"], json!(false));
    let cached_at2 = fresh2["cache"]["cachedAt"].as_str().unwrap().to_string();
    assert_ne!(cached_at2, cached_at);
    let fallback2 = fetch_with_cache(&db_path, item_key, "抓取装备适配英雄", async {
        Err::<Value, String>("请求超时".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback2["cache"]["fromCache"], json!(true));
    assert_eq!(fallback2["cache"]["cachedAt"], json!(cached_at2));
    assert_eq!(fallback2["champions"], json!([]));
    assert_eq!(
        fallback2["meta"]["fetchedAt"],
        json!("2026-12-17T09:00:00.000Z")
    );
}
#[tokio::test]
async fn empty_champions_array_is_cached_as_success() {
    let dir = TempDir::new("empty-success");
    let db_path = dir.path.join("tft.db");
    let payload = build_payload("__invalid__", Vec::new(), "2026-12-17T08:00:00.000Z");

    // 空数组是成功响应：正常写缓存并返回 fromCache=false
    let fresh = fetch_with_cache(&db_path, "__invalid__", "抓取装备适配英雄", async {
        Ok::<Value, String>(payload.clone())
    })
    .await
    .unwrap();
    assert_eq!(fresh["champions"], json!([]));
    assert_eq!(fresh["cache"]["fromCache"], json!(false));
    assert!(fresh["cache"]["cachedAt"].as_str().is_some());
    let cached = read_cache(&db_path, "__invalid__").expect("空数组结果应写入缓存");
    assert_eq!(cached.payload["champions"], json!([]));
    assert_eq!(cached.payload["itemKey"], json!("__invalid__"));

    // 失败时可回退到空数组缓存
    let fallback = fetch_with_cache(&db_path, "__invalid__", "抓取装备适配英雄", async {
        Err::<Value, String>("模拟断网".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback["champions"], json!([]));
    assert_eq!(fallback["cache"]["fromCache"], json!(true));
    assert_eq!(fallback["cache"]["cachedAt"], json!(cached.cached_at));
}
#[tokio::test]
async fn corrupt_cache_is_ignored_and_treated_as_missing() {
    let dir = TempDir::new("cache-corrupt");
    let db_path = dir.path.join("tft.db");
    let conn = crate::db::open_at(&db_path).unwrap();

    for (payload, cached_at) in [
        ("{ not json", "2026-12-17T08:00:00.000Z"),
        ("", "2026-12-17T08:00:00.000Z"),
        (r#"{"itemKey":"DA_InfinityEdge","champions":[]}"#, ""),
        ("[]", "2026-12-17T08:00:00.000Z"),
        ("\"oops\"", "2026-12-17T08:00:00.000Z"),
    ] {
        conn.execute(
            "INSERT OR REPLACE INTO opgg_cache (module, cache_key, payload, cached_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![MODULE_ITEM_CHAMPIONS, "DA_InfinityEdge", payload, cached_at],
        )
        .unwrap();
        assert!(read_cache(&db_path, "DA_InfinityEdge").is_none());
        let err = fetch_with_cache(&db_path, "DA_InfinityEdge", "抓取装备适配英雄", async {
            Err::<Value, String>("模拟断网".to_string())
        })
        .await
        .unwrap_err();
        assert!(err.contains("抓取装备适配英雄失败且无可用缓存"));
        assert!(err.contains("模拟断网"));
    }
}
#[tokio::test]
async fn command_rejects_empty_item_key_without_network() {
    let err = opgg_item_champions("   ".to_string()).await.unwrap_err();
    assert_eq!(err, "InvalidArg: itemKey 不能为空");
    let err = opgg_item_champions(String::new()).await.unwrap_err();
    assert_eq!(err, "InvalidArg: itemKey 不能为空");
}
