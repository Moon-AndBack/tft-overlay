use rusqlite::params;
use serde_json::{json, Value};

use super::cache::{fetch_with_cache, read_cache};
use super::fetch::{champion_detail_url, item_detail_url};
use super::loaders::{load_item_detail_with_body, parse_item_detail_body};
use super::tests_common::{fixture_text, TempDir};
use super::*;
#[tokio::test]
async fn cache_fallback_returns_cached_payload_with_original_timestamp() {
    let dir = TempDir::new("cache-fallback");
    let db_path = dir.path.join("tft.db");
    let key = "comps:global:PLATINUM+:72";
    let payload = json!({"comps": [{"id": "c1"}], "meta": {"patch": "19.2"}});

    // 1) 首次成功：写缓存，fromCache=false，cachedAt 非空
    let fresh = fetch_with_cache(&db_path, MODULE_COMPS, key, "抓取阵容列表", async {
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
    assert_eq!(fresh["comps"][0]["id"], json!("c1"));

    // 缓存写入 SQLite（payload 不含 cache），可被 read_cache 命中
    let cached = read_cache(&db_path, MODULE_COMPS, key).expect("缓存应已写入");
    assert_eq!(cached.cached_at, cached_at);
    assert!(cached.payload.get("cache").is_none());
    assert_eq!(cached.payload["comps"], payload["comps"]);

    // 2) 抓取失败：回退缓存的 payload 与原 cachedAt，fromCache=true
    let fallback = fetch_with_cache(&db_path, MODULE_COMPS, key, "抓取阵容列表", async {
        Err::<Value, String>("网络请求失败: 模拟断网".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback["cache"]["fromCache"], json!(true));
    assert_eq!(fallback["cache"]["cachedAt"], json!(cached_at));
    assert_eq!(fallback["comps"], payload["comps"]);
    assert_eq!(fallback["meta"], payload["meta"]);

    // 3) 不同查询参数 / 不同模块没有缓存 → Err，不误用其他 key 的缓存
    let err = fetch_with_cache(
        &db_path,
        MODULE_COMPS,
        "comps:kr:PLATINUM+:72",
        "抓取阵容列表",
        async { Err::<Value, String>("网络请求失败: 模拟断网".to_string()) },
    )
    .await
    .unwrap_err();
    assert!(
        err.contains("抓取阵容列表失败且无可用缓存"),
        "unexpected: {err}"
    );
    assert!(err.contains("模拟断网"));
    let err_other_module =
        fetch_with_cache(&db_path, MODULE_CHAMPIONS, key, "抓取英雄列表", async {
            Err::<Value, String>("超时".to_string())
        })
        .await
        .unwrap_err();
    assert!(err_other_module.starts_with("抓取英雄列表失败且无可用缓存: "));

    // 4) “未找到”类错误无缓存时直接透出，不加前缀
    let not_found = fetch_with_cache(
        &db_path,
        MODULE_COMP_DETAIL,
        "comp-detail:x",
        "抓取阵容详情",
        async { Err::<Value, String>("未找到该阵容（deckId=x）".to_string()) },
    )
    .await
    .unwrap_err();
    assert_eq!(not_found, "未找到该阵容（deckId=x）");

    // 5) 新一次成功覆盖缓存；回退取到最新 payload 与对应 cachedAt
    let payload2 = json!({"comps": [{"id": "c2"}], "meta": {"patch": "19.3"}});
    let fresh2 = fetch_with_cache(&db_path, MODULE_COMPS, key, "抓取阵容列表", async {
        Ok::<Value, String>(payload2.clone())
    })
    .await
    .unwrap();
    assert_eq!(fresh2["cache"]["fromCache"], json!(false));
    let cached_at2 = fresh2["cache"]["cachedAt"].as_str().unwrap().to_string();
    let fallback2 = fetch_with_cache(&db_path, MODULE_COMPS, key, "抓取阵容列表", async {
        Err::<Value, String>("断网".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback2["cache"]["fromCache"], json!(true));
    assert_eq!(fallback2["cache"]["cachedAt"], json!(cached_at2));
    assert_eq!(fallback2["comps"][0]["id"], json!("c2"));
}
#[tokio::test]
async fn corrupt_cache_is_ignored_and_treated_as_missing() {
    let dir = TempDir::new("cache-corrupt");
    let db_path = dir.path.join("tft.db");
    let key = "augments";
    let conn = crate::db::open_at(&db_path).unwrap();

    for (payload, cached_at) in [
        ("{ not json", "2026-12-17T08:00:00.000Z"),
        ("", "2026-12-17T08:00:00.000Z"),
        (r#"{"augments":[]}"#, ""),
        ("[]", "2026-12-17T08:00:00.000Z"),
        ("\"oops\"", "2026-12-17T08:00:00.000Z"),
    ] {
        conn.execute(
            "INSERT OR REPLACE INTO opgg_cache (module, cache_key, payload, cached_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![MODULE_AUGMENTS, key, payload, cached_at],
        )
        .unwrap();
        assert!(read_cache(&db_path, MODULE_AUGMENTS, key).is_none());
        let err = fetch_with_cache(&db_path, MODULE_AUGMENTS, key, "抓取强化符文", async {
            Err::<Value, String>("模拟断网".to_string())
        })
        .await
        .unwrap_err();
        assert!(err.contains("抓取强化符文失败且无可用缓存"));
    }
}
#[tokio::test]
async fn item_stats_cache_fallback_is_scoped_by_region_and_tier() {
    let dir = TempDir::new("item-stats-cache");
    let db_path = dir.path.join("tft.db");
    let key = "item-stats:global:PLATINUM+";
    let payload = json!({
        "items": [{"key": "I1", "avgPlacement": 3.9, "winRate": 0.2}],
        "meta": {"version": "19.1c", "region": "global", "tier": "PLATINUM+", "season": 19}
    });

    let fresh = fetch_with_cache(&db_path, MODULE_ITEM_STATS, key, "抓取装备统计", async {
        Ok::<Value, String>(payload.clone())
    })
    .await
    .unwrap();
    assert_eq!(fresh["cache"]["fromCache"], json!(false));
    let cached_at = fresh["cache"]["cachedAt"]
        .as_str()
        .expect("cachedAt")
        .to_string();
    assert!(read_cache(&db_path, MODULE_ITEM_STATS, key).is_some());

    let fallback = fetch_with_cache(&db_path, MODULE_ITEM_STATS, key, "抓取装备统计", async {
        Err::<Value, String>("网络请求失败: 模拟断网".to_string())
    })
    .await
    .unwrap();
    assert_eq!(fallback["cache"]["fromCache"], json!(true));
    assert_eq!(fallback["cache"]["cachedAt"], json!(cached_at));
    assert_eq!(fallback["items"], payload["items"]);
    assert_eq!(fallback["meta"], payload["meta"]);

    // 不同 region / tier 使用独立缓存键，不误用其他参数组合的缓存
    for other_key in ["item-stats:kr:PLATINUM+", "item-stats:global:DIAMOND+"] {
        let err = fetch_with_cache(
            &db_path,
            MODULE_ITEM_STATS,
            other_key,
            "抓取装备统计",
            async { Err::<Value, String>("网络请求失败: 模拟断网".to_string()) },
        )
        .await
        .unwrap_err();
        assert!(
            err.contains("抓取装备统计失败且无可用缓存"),
            "unexpected: {err}"
        );
        assert!(read_cache(&db_path, MODULE_ITEM_STATS, other_key).is_none());
    }
}
#[tokio::test]
async fn item_detail_invalid_key_flight_404_returns_not_found_and_writes_no_cache() {
    let dir = TempDir::new("item-detail-404");
    let db_path = dir.path.join("tft.db");
    let not_found = "2d:E{\"digest\":\"NEXT_HTTP_ERROR_FALLBACK;404\"}\n";

    let err = load_item_detail_with_body(&db_path, "__invalid__", "global", "PLATINUM+", async {
        Ok::<String, String>(not_found.to_string())
    })
    .await
    .unwrap_err();
    assert_eq!(err, "未找到该装备（itemKey=__invalid__）");
    assert!(read_cache(
        &db_path,
        MODULE_ITEM_DETAIL,
        "item-detail:__invalid__:global:PLATINUM+"
    )
    .is_none());

    // 纯解析层同样直接返回中文未找到（真实 __invalid__ 响应为 HTTP 200 flight 内含 404 回退）
    let err = parse_item_detail_body(not_found, "__invalid__", "global", "PLATINUM+").unwrap_err();
    assert_eq!(err, "未找到该装备（itemKey=__invalid__）");
}
#[tokio::test]
async fn item_detail_cache_fallback_is_scoped_by_key_region_and_tier() {
    let dir = TempDir::new("item-detail-cache");
    let db_path = dir.path.join("tft.db");
    let body = fixture_text("item-detail.txt");
    let key = "item-detail:DA_Artifact_GoldCollector:global:DIAMOND+";

    let fresh = load_item_detail_with_body(
        &db_path,
        "DA_Artifact_GoldCollector",
        "global",
        "DIAMOND+",
        async { Ok::<String, String>(body.clone()) },
    )
    .await
    .unwrap();
    assert_eq!(fresh["cache"]["fromCache"], json!(false));
    let cached_at = fresh["cache"]["cachedAt"]
        .as_str()
        .expect("cachedAt 应非空")
        .to_string();
    assert!(chrono::DateTime::parse_from_rfc3339(&cached_at).is_ok());
    assert_eq!(fresh["item"]["key"], json!("DA_Artifact_GoldCollector"));
    assert_eq!(fresh["champions"].as_array().unwrap().len(), 71);
    assert!(read_cache(&db_path, MODULE_ITEM_DETAIL, key).is_some());

    let fallback = load_item_detail_with_body(
        &db_path,
        "DA_Artifact_GoldCollector",
        "global",
        "DIAMOND+",
        async { Err::<String, String>("网络请求失败: 模拟断网".to_string()) },
    )
    .await
    .unwrap();
    assert_eq!(fallback["cache"]["fromCache"], json!(true));
    assert_eq!(fallback["cache"]["cachedAt"], json!(cached_at));
    assert_eq!(fallback["item"], fresh["item"]);
    assert_eq!(fallback["stats"], fresh["stats"]);
    assert_eq!(fallback["champions"], fresh["champions"]);

    // 解析失败（status != ready）同样回退同 key 缓存
    let not_ready = r#"0:["$","div",null,{"detail":{"status":"loading","data":{"metadata":{"champions":[],"items":[]}},"item":{"key":"X"},"stats":{},"champions":[]}}]
"#;
    let fallback2 = load_item_detail_with_body(
        &db_path,
        "DA_Artifact_GoldCollector",
        "global",
        "DIAMOND+",
        async { Ok::<String, String>(not_ready.to_string()) },
    )
    .await
    .unwrap();
    assert_eq!(fallback2["cache"]["fromCache"], json!(true));
    assert_eq!(fallback2["cache"]["cachedAt"], json!(cached_at));

    // 不同 key / region / tier 使用独立缓存键，不误用其他参数组合的缓存
    for (other_key, other_region, other_tier) in [
        ("DA_Artifact_GoldCollector", "global", "PLATINUM+"),
        ("DA_Artifact_GoldCollector", "kr", "DIAMOND+"),
        ("DA_AdaptiveHelm", "global", "DIAMOND+"),
    ] {
        let err =
            load_item_detail_with_body(&db_path, other_key, other_region, other_tier, async {
                Err::<String, String>("网络请求失败: 模拟断网".to_string())
            })
            .await
            .unwrap_err();
        assert!(
            err.contains("抓取装备详情失败且无可用缓存"),
            "unexpected: {err}"
        );
    }
    for other_key in [
        "item-detail:DA_Artifact_GoldCollector:global:PLATINUM+",
        "item-detail:DA_Artifact_GoldCollector:kr:DIAMOND+",
        "item-detail:DA_AdaptiveHelm:global:DIAMOND+",
    ] {
        assert!(read_cache(&db_path, MODULE_ITEM_DETAIL, other_key).is_none());
    }

    // 未找到（__invalid__）无缓存时直接透出，不加“抓取失败且无可用缓存”前缀
    let err = load_item_detail_with_body(&db_path, "__invalid__", "global", "DIAMOND+", async {
        Ok::<String, String>("2d:E{\"digest\":\"NEXT_HTTP_ERROR_FALLBACK;404\"}\n".to_string())
    })
    .await
    .unwrap_err();
    assert_eq!(err, "未找到该装备（itemKey=__invalid__）");
}
#[tokio::test]
async fn commands_reject_empty_ids_without_network() {
    let err = opgg_comp_detail("   ".to_string(), None, None, None, None, None)
        .await
        .unwrap_err();
    assert!(err.contains("deckId"), "unexpected: {err}");
    let err = opgg_champion_detail(String::new(), None, None)
        .await
        .unwrap_err();
    assert!(err.contains("championKey"), "unexpected: {err}");
    let err = opgg_item_detail("   ".to_string(), None, None)
        .await
        .unwrap_err();
    assert_eq!(err, "InvalidArg: itemKey 不能为空");
    assert!(champion_detail_url("DA_19_Ahri")
        .unwrap()
        .ends_with("/zh-cn/tft/meta-trends/champion/DA_19_Ahri"));
    assert!(item_detail_url("DA_Artifact_GoldCollector")
        .unwrap()
        .ends_with("/zh-cn/tft/meta-trends/item/DA_Artifact_GoldCollector"));
}
