//! 补丁筛选（version/runId 参数、缓存键后缀、meta.patches）的单元测试。

use serde_json::json;

use super::comps::normalize_comps_payload;
use super::helpers::normalize_optional_param;
use super::loaders::{comp_detail_query, comps_query, patch_query};
use super::patches::normalize_patch_options;

#[test]
fn normalize_optional_param_trims_and_drops_empty() {
    assert_eq!(normalize_optional_param(None), None);
    assert_eq!(normalize_optional_param(Some(String::new())), None);
    assert_eq!(normalize_optional_param(Some("   ".to_string())), None);
    assert_eq!(
        normalize_optional_param(Some(" set19-v54 ".to_string())),
        Some("set19-v54".to_string())
    );
}

#[test]
fn patch_query_appends_only_non_empty_params() {
    assert_eq!(patch_query(None, None), Vec::<(&str, &str)>::new());
    assert_eq!(patch_query(Some(""), Some("")), Vec::<(&str, &str)>::new());
    assert_eq!(
        patch_query(Some("set19-v54"), None),
        vec![("version", "set19-v54")]
    );
    assert_eq!(
        patch_query(None, Some("20261219T172346Z")),
        vec![("runId", "20261219T172346Z")]
    );
    assert_eq!(
        patch_query(Some("set19-v54"), Some("20261219T172346Z")),
        vec![("version", "set19-v54"), ("runId", "20261219T172346Z")]
    );
}

#[test]
fn comps_and_detail_queries_include_patch_params() {
    assert_eq!(
        comps_query("global", "PLATINUM+", "72", None, None),
        vec![
            ("region", "global"),
            ("tier", "PLATINUM+"),
            ("window", "72")
        ]
    );
    assert_eq!(
        comps_query(
            "global",
            "PLATINUM+",
            "72",
            Some("set19-v54"),
            Some("20261219T172346Z")
        ),
        vec![
            ("region", "global"),
            ("tier", "PLATINUM+"),
            ("window", "72"),
            ("version", "set19-v54"),
            ("runId", "20261219T172346Z")
        ]
    );
    assert_eq!(
        comp_detail_query("deck1", "global", "PLATINUM+", "72", None, None),
        vec![
            ("region", "global"),
            ("tier", "PLATINUM+"),
            ("window", "72"),
            ("deckId", "deck1")
        ]
    );
    assert_eq!(
        comp_detail_query("deck1", "global", "PLATINUM+", "72", Some("v"), Some("r")),
        vec![
            ("region", "global"),
            ("tier", "PLATINUM+"),
            ("window", "72"),
            ("deckId", "deck1"),
            ("version", "v"),
            ("runId", "r")
        ]
    );
}

#[test]
fn patch_options_parse_active_and_archives() {
    let metadata = json!({
        "currentPatch": "19.2b",
        "active": {
            "artifactVersion": "set19-v54",
            "runId": "20261219T172346Z",
            "patch": "19.2b"
        },
        "archives": [
            // 与 active 完全相同：去重后不重复出现
            {"artifactVersion": "set19-v54", "runId": "20261219T172346Z", "set": 19, "patch": "19.2b"},
            {"artifactVersion": "set19-v47", "runId": "20261215T173834Z", "set": 19, "patch": "19.1c"}
        ]
    });
    assert_eq!(
        normalize_patch_options(Some(&metadata)),
        vec![
            json!({
                "patch": "19.2b",
                "version": "set19-v54",
                "runId": "20261219T172346Z",
                "active": true
            }),
            json!({
                "patch": "19.1c",
                "version": "set19-v47",
                "runId": "20261215T173834Z",
                "active": false
            })
        ]
    );
}

#[test]
fn patch_options_tolerate_missing_and_dirty_metadata() {
    assert!(normalize_patch_options(None).is_empty());
    assert!(normalize_patch_options(Some(&json!("bad"))).is_empty());
    assert!(normalize_patch_options(Some(&json!({}))).is_empty());

    // 无 active 对象时用 currentPatch 标记对应 archive；脏条目跳过、重复条目去重。
    let metadata = json!({
        "currentPatch": " 19.1c ",
        "archives": [
            null,
            "bad",
            {"patch": ""},
            {"artifactVersion": 7},
            {"artifactVersion": "set19-v47", "runId": "20261215T173834Z", "patch": "19.1c"},
            {"artifactVersion": "set19-v47", "runId": "20261215T173834Z", "patch": "19.1c"}
        ]
    });
    assert_eq!(
        normalize_patch_options(Some(&metadata)),
        vec![json!({
            "patch": "19.1c",
            "version": "set19-v47",
            "runId": "20261215T173834Z",
            "active": true
        })]
    );

    // 字段部分缺失：保留条目，缺失字段为 null。
    let metadata = json!({"archives": [{"patch": "19.2"}]});
    assert_eq!(
        normalize_patch_options(Some(&metadata)),
        vec![json!({
            "patch": "19.2",
            "version": null,
            "runId": null,
            "active": false
        })]
    );
}

#[test]
fn comps_meta_patches_come_from_payload_metadata() {
    let payload = json!({
        "value": {
            "generation": {
                "artifactVersion": "set19-v54",
                "runId": "20261219T172346Z",
                "set": 19,
                "patch": "19.2b"
            },
            "metadata": {
                "currentPatch": "19.2b",
                "active": {
                    "artifactVersion": "set19-v54",
                    "runId": "20261219T172346Z",
                    "patch": "19.2b"
                },
                "archives": [
                    {"artifactVersion": "set19-v47", "runId": "20261215T173834Z", "patch": "19.1c"}
                ]
            },
            "comps": []
        }
    });
    let result = normalize_comps_payload(&payload, "global", "PLATINUM+", "72").unwrap();
    assert_eq!(result["meta"]["patch"], json!("19.2b"));
    assert_eq!(result["meta"]["runId"], json!("20261219T172346Z"));
    assert_eq!(
        result["meta"]["patches"],
        json!([
            {
                "patch": "19.2b",
                "version": "set19-v54",
                "runId": "20261219T172346Z",
                "active": true
            },
            {
                "patch": "19.1c",
                "version": "set19-v47",
                "runId": "20261215T173834Z",
                "active": false
            }
        ])
    );
}
