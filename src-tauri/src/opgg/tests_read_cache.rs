//! `opgg_read_cache` 只读缓存命令的单元测试（缓存命中 / 未命中 / 参数归一化）。

use rusqlite::params;
use serde_json::{json, Value};

use super::cache::fetch_with_cache;
use super::loaders::{
    augments_cache_key, champion_detail_cache_key, champions_cache_key, comp_detail_cache_key,
    comps_cache_key, item_detail_cache_key, item_stats_cache_key, items_guide_cache_key,
    load_item_detail_with_body, read_cache_at, CacheKind,
};
use super::tests_common::{fixture_text, TempDir};
use super::*;

#[test]
fn cache_kind_parse_normalizes_case_and_separators() {
    for (raw, expected) in [
        ("comps", CacheKind::Comps),
        (" COMP_DETAIL ", CacheKind::CompDetail),
        ("comp-detail", CacheKind::CompDetail),
        ("compDetail", CacheKind::CompDetail),
        ("Champions", CacheKind::Champions),
        ("champion_detail", CacheKind::ChampionDetail),
        ("augments", CacheKind::Augments),
        ("items-guide", CacheKind::ItemsGuide),
        ("itemStats", CacheKind::ItemStats),
        ("item_detail", CacheKind::ItemDetail),
    ] {
        assert_eq!(CacheKind::parse(raw), Some(expected), "raw={raw}");
    }
    for raw in ["", "  ", "unknown", "comp", "items"] {
        assert_eq!(CacheKind::parse(raw), None, "raw={raw}");
    }
}

#[test]
fn cache_kind_keys_match_existing_cache_key_formats() {
    // 阵容类键带补丁后缀：缺省（最新补丁）用 `-` 占位，历史补丁用 version/runId。
    assert_eq!(
        comps_cache_key("global", "PLATINUM+", "72", None, None),
        "comps:global:PLATINUM+:72:-:-"
    );
    assert_eq!(
        comps_cache_key(
            "global",
            "PLATINUM+",
            "72",
            Some("set19-v54"),
            Some("20261219T172346Z")
        ),
        "comps:global:PLATINUM+:72:set19-v54:20261219T172346Z"
    );
    // 空串与缺省等价（都归一为 `-`）。
    assert_eq!(
        comps_cache_key("global", "PLATINUM+", "72", Some(""), Some("")),
        "comps:global:PLATINUM+:72:-:-"
    );
    assert_eq!(
        comp_detail_cache_key("deck1", "global", "PLATINUM+", "72", None, None),
        "comp-detail:global:PLATINUM+:72:deck1:-:-"
    );
    assert_eq!(
        comp_detail_cache_key(
            "deck1",
            "global",
            "PLATINUM+",
            "72",
            Some("set19-v47"),
            Some("20261215T173834Z")
        ),
        "comp-detail:global:PLATINUM+:72:deck1:set19-v47:20261215T173834Z"
    );
    assert_eq!(champions_cache_key("global"), "champions:global");
    assert_eq!(
        champion_detail_cache_key("DA_19_Ahri", "global", "PLATINUM+"),
        "champion-detail:DA_19_Ahri:global:PLATINUM+"
    );
    assert_eq!(augments_cache_key(), "augments");
    assert_eq!(items_guide_cache_key(), "items-guide");
    assert_eq!(
        item_stats_cache_key("global", "PLATINUM+"),
        "item-stats:global:PLATINUM+"
    );
    assert_eq!(
        item_detail_cache_key("X", "global", "PLATINUM+"),
        "item-detail:X:global:PLATINUM+"
    );

    // kind → 键映射：无 id 的 kind 忽略 id，详情类 kind trim id
    let (region, tier, window) = ("global", "PLATINUM+", "72");
    assert_eq!(
        CacheKind::Comps
            .key(None, region, tier, window, None, None)
            .as_deref(),
        Some("comps:global:PLATINUM+:72:-:-")
    );
    assert_eq!(
        CacheKind::Comps
            .key(
                None,
                region,
                tier,
                window,
                Some("set19-v54"),
                Some("20261219T172346Z"),
            )
            .as_deref(),
        Some("comps:global:PLATINUM+:72:set19-v54:20261219T172346Z")
    );
    assert_eq!(
        CacheKind::CompDetail
            .key(Some(" deck1 "), region, tier, window, None, None)
            .as_deref(),
        Some("comp-detail:global:PLATINUM+:72:deck1:-:-")
    );
    assert_eq!(
        CacheKind::Champions
            .key(None, region, tier, window, None, None)
            .as_deref(),
        Some("champions:global")
    );
    assert_eq!(
        CacheKind::ChampionDetail
            .key(Some("DA_19_Ahri"), region, tier, window, None, None)
            .as_deref(),
        Some("champion-detail:DA_19_Ahri:global:PLATINUM+")
    );
    assert_eq!(
        CacheKind::Augments
            .key(None, region, tier, window, None, None)
            .as_deref(),
        Some("augments")
    );
    assert_eq!(
        CacheKind::ItemsGuide
            .key(None, region, tier, window, None, None)
            .as_deref(),
        Some("items-guide")
    );
    assert_eq!(
        CacheKind::ItemStats
            .key(None, region, tier, window, None, None)
            .as_deref(),
        Some("item-stats:global:PLATINUM+")
    );
    assert_eq!(
        CacheKind::ItemDetail
            .key(Some("X"), region, tier, window, None, None)
            .as_deref(),
        Some("item-detail:X:global:PLATINUM+")
    );

    // 详情类 kind 缺 id / 空白 id → None（视为无缓存）
    assert_eq!(
        CacheKind::CompDetail.key(None, region, tier, window, None, None),
        None
    );
    assert_eq!(
        CacheKind::ChampionDetail.key(Some("   "), region, tier, window, None, None),
        None
    );
    assert_eq!(
        CacheKind::ItemDetail.key(None, region, tier, window, None, None),
        None
    );
}

#[tokio::test]
async fn read_cache_at_returns_cached_payload_or_null() {
    let dir = TempDir::new("read-cache");
    let db_path = dir.path.join("tft.db");
    let payload = json!({"comps": [{"id": "c1"}], "meta": {"patch": "19.2"}});
    let fresh = fetch_with_cache(
        &db_path,
        MODULE_COMPS,
        &comps_cache_key("global", "PLATINUM+", "72", None, None),
        "抓取阵容列表",
        async { Ok::<Value, String>(payload.clone()) },
    )
    .await
    .unwrap();
    let cached_at = fresh["cache"]["cachedAt"].as_str().unwrap().to_string();

    // 命中：参数缺省 / 空白串 / 显式默认值都归一化到同一键，fromCache=true 且保留原 cachedAt
    for (region, tier, window) in [
        (None, None, None),
        (Some(""), Some("  "), Some(" ")),
        (Some(" global "), Some("PLATINUM+"), Some("72")),
    ] {
        let hit = read_cache_at(&db_path, "comps", None, region, tier, window, None, None)
            .unwrap()
            .expect("应命中缓存");
        assert_eq!(hit["cache"]["fromCache"], json!(true));
        assert_eq!(hit["cache"]["cachedAt"], json!(cached_at));
        assert_eq!(hit["comps"], payload["comps"]);
        assert_eq!(hit["meta"], payload["meta"]);
    }

    // 未命中：无缓存模块 / 不同查询参数 → null
    assert!(
        read_cache_at(&db_path, "augments", None, None, None, None, None, None)
            .unwrap()
            .is_none()
    );
    assert!(
        read_cache_at(&db_path, "comps", None, Some("kr"), None, None, None, None)
            .unwrap()
            .is_none()
    );

    // 未知 kind → 中文 Err（调用方错误，不当作无缓存）
    let err = read_cache_at(&db_path, "nope", None, None, None, None, None, None).unwrap_err();
    assert!(err.contains("未知的缓存类型"), "unexpected: {err}");
    assert!(err.contains("nope"));
}

#[tokio::test]
async fn read_cache_at_normalizes_detail_ids_and_scopes_by_params() {
    let dir = TempDir::new("read-cache-detail");
    let db_path = dir.path.join("tft.db");
    let payload = json!({"itemKey": "X", "item": {"key": "X"}, "meta": {}});
    fetch_with_cache(
        &db_path,
        MODULE_ITEM_DETAIL,
        &item_detail_cache_key("X", "global", "PLATINUM+"),
        "抓取装备详情",
        async { Ok::<Value, String>(payload.clone()) },
    )
    .await
    .unwrap();

    let hit = read_cache_at(
        &db_path,
        "itemDetail",
        Some(" X "),
        None,
        None,
        None,
        None,
        None,
    )
    .unwrap()
    .expect("trim 后的 id 应命中");
    assert_eq!(hit["item"]["key"], json!("X"));
    assert_eq!(hit["cache"]["fromCache"], json!(true));

    // 缺 id / 空白 id / 不同 region / 不同 id 均不命中
    for (id, region) in [
        (None, None),
        (Some("   "), None),
        (Some("X"), Some("kr")),
        (Some("Y"), None),
    ] {
        assert!(
            read_cache_at(&db_path, "itemDetail", id, region, None, None, None, None)
                .unwrap()
                .is_none(),
            "id={id:?} region={region:?}"
        );
    }
}

#[tokio::test]
async fn read_cache_at_hits_cache_written_by_item_detail_loader() {
    let dir = TempDir::new("read-cache-item-loader");
    let db_path = dir.path.join("tft.db");
    let body = fixture_text("item-detail.txt");
    load_item_detail_with_body(
        &db_path,
        "DA_Artifact_GoldCollector",
        "global",
        "DIAMOND+",
        async { Ok::<String, String>(body) },
    )
    .await
    .unwrap();

    let hit = read_cache_at(
        &db_path,
        "item-detail",
        Some("DA_Artifact_GoldCollector"),
        Some("global"),
        Some("DIAMOND+"),
        None,
        None,
        None,
    )
    .unwrap()
    .expect("加载器写入的缓存应可被只读命令命中");
    assert_eq!(hit["cache"]["fromCache"], json!(true));
    assert_eq!(hit["item"]["key"], json!("DA_Artifact_GoldCollector"));
}

#[tokio::test]
async fn read_cache_at_scopes_comps_by_patch_params() {
    let dir = TempDir::new("read-cache-patch");
    let db_path = dir.path.join("tft.db");
    let latest = json!({"comps": [{"id": "latest"}], "meta": {}});
    let historical = json!({"comps": [{"id": "19.2"}], "meta": {}});
    for (payload, version, run_id) in [
        (latest.clone(), None, None),
        (
            historical.clone(),
            Some("set19-v54"),
            Some("20261219T172346Z"),
        ),
    ] {
        fetch_with_cache(
            &db_path,
            MODULE_COMPS,
            &comps_cache_key("global", "PLATINUM+", "72", version, run_id),
            "抓取阵容列表",
            async { Ok::<Value, String>(payload.clone()) },
        )
        .await
        .unwrap();
    }

    // 显式补丁参数（含首尾空白）：命中对应历史补丁缓存。
    let hit = read_cache_at(
        &db_path,
        "comps",
        None,
        None,
        None,
        None,
        Some(" set19-v54 "),
        Some(" 20261219T172346Z "),
    )
    .unwrap()
    .expect("历史补丁缓存应命中");
    assert_eq!(hit["comps"], historical["comps"]);

    // 空白补丁参数归一为未传：命中最新补丁缓存。
    let hit = read_cache_at(
        &db_path,
        "comps",
        None,
        None,
        None,
        None,
        Some(" "),
        Some(""),
    )
    .unwrap()
    .expect("空白补丁参数应按最新补丁命中");
    assert_eq!(hit["comps"], latest["comps"]);

    // 不同 version / 只传一个参数 → 未命中（键必须完全一致）。
    for (version, run_id) in [
        (Some("set19-v47"), Some("20261219T172346Z")),
        (Some("set19-v54"), None),
        (None, Some("20261219T172346Z")),
    ] {
        assert!(
            read_cache_at(&db_path, "comps", None, None, None, None, version, run_id)
                .unwrap()
                .is_none(),
            "version={version:?} run_id={run_id:?}"
        );
    }
}

#[test]
fn read_cache_at_treats_corrupt_cache_as_missing() {
    let dir = TempDir::new("read-cache-corrupt");
    let db_path = dir.path.join("tft.db");
    let conn = crate::db::open_at(&db_path).unwrap();
    conn.execute(
        "INSERT OR REPLACE INTO opgg_cache (module, cache_key, payload, cached_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![
            MODULE_AUGMENTS,
            augments_cache_key(),
            "{ not json",
            "2026-12-17T08:00:00.000Z"
        ],
    )
    .unwrap();
    assert!(
        read_cache_at(&db_path, "augments", None, None, None, None, None, None)
            .unwrap()
            .is_none()
    );
}
