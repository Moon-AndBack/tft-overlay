use reqwest::header::{ACCEPT_LANGUAGE, USER_AGENT};
use serde_json::{json, Map, Value};

use super::fetch::{
    champion_detail_url, default_headers, is_flight_not_found, item_detail_url, HTTP_CLIENT,
};
use super::flight::FlightDoc;
use super::helpers::{normalize_param, now_iso, run_id_to_iso};
use super::USER_AGENT_VALUE;
const DEMO_FLIGHT: &str = r#":HL["https://cdn.example.com/a.css","style"]
1:"$Sreact.fragment"
2:I[406649,["$2"],"default"]
f:[["$","$L72",null,{"main":"tft"}],["$L8a",false,["$","main",null,{"children":["$","$L8c",null,{"payload":"$10:1:1:props:children:2:props:context"}],"demo":{"tab":"demo","payload":"$10:1:1:props:children:2:props:context","tabCopy":"$10:1:1:props:children:2:props:tab","versionRef":"$10:1:1:props:children:2:props:context:version","items":["$10:1:1:props:children:2:props:tab","$undefined","$L9b","$10:9:props:missing"],"plain":"hello"}}]]]
10:[["$","$L7b",null,{}],["$L96",["$","$L97",null,{"children":[null,false,["$","$L98",null,{"tab":"demo","context":{"version":"9.9"}}]]}]]]
c:"$undefined"
2d:E{"digest":"NEXT_HTTP_ERROR_FALLBACK;404"}
"#;
#[test]
fn flight_doc_parses_rows_and_resolves_refs() {
    let doc = FlightDoc::parse(DEMO_FLIGHT);
    assert!(doc.rows.contains_key("f"));
    assert!(doc.rows.contains_key("10"));
    assert!(doc.rows.contains_key("1"));
    assert!(doc.rows.contains_key("c"));
    // 非 JSON 负载（`2:I[...]` / `2d:E{...}`）与非十六进制行 id 被忽略
    assert!(!doc.rows.contains_key("2"));
    assert!(!doc.rows.contains_key("2d"));

    // 数组下标 + props(=元组下标 3) + 对象键
    assert_eq!(
        doc.resolve_ref("$10:1:1:props:children:2:props:tab", 0),
        Some(json!("demo"))
    );
    assert_eq!(
        doc.resolve_ref("$10:1:1:props:children:2:props:context:version", 0),
        Some(json!("9.9"))
    );
    // 链式引用：tabCopy -> row 10 的 tab 引用
    assert_eq!(
        doc.resolve_ref("$f:1:2:props:demo:tabCopy", 0),
        Some(json!("demo"))
    );
    assert_eq!(
        doc.resolve_ref("$f:1:2:props:demo:plain", 0),
        Some(json!("hello"))
    );
    // 解析不到 / 非法引用返回 None
    assert_eq!(doc.resolve_ref("$10:9:props:missing", 0), None);
    assert_eq!(doc.resolve_ref("$zzz:1", 0), None);
    assert_eq!(doc.resolve_ref("$L9b", 0), None);
    assert_eq!(doc.resolve_ref("$undefined", 0), None);

    // 在行树中按谓词定位对象
    let found = doc
        .find_in_rows(&|map: &Map<String, Value>| {
            map.get("tab").and_then(Value::as_str) == Some("demo")
                && map.get("context").map(Value::is_object).unwrap_or(false)
        })
        .expect("应能找到 demo 数据对象");
    let resolved = doc.deep_resolve(found);
    assert_eq!(resolved["context"]["version"], json!("9.9"));

    // deep_resolve：还原引用、$undefined -> null、客户端引用与未解析引用原样保留
    let raw = json!({
        "payload": "$f:1:2:props:demo:payload",
        "tab": "$f:1:2:props:demo:tabCopy",
        "version": "$f:1:2:props:demo:versionRef",
        "items": "$f:1:2:props:demo:items",
        "plain": "$f:1:2:props:demo:plain",
    });
    let deep = doc.deep_resolve(&raw);
    assert_eq!(deep["payload"], json!({"version": "9.9"}));
    assert_eq!(deep["tab"], json!("demo"));
    assert_eq!(deep["version"], json!("9.9"));
    assert_eq!(
        deep["items"],
        json!(["demo", null, "$L9b", "$10:9:props:missing"])
    );
    assert_eq!(deep["plain"], json!("hello"));
}
#[test]
fn flight_not_found_detection_and_meta_helpers() {
    let not_found = "2d:E{\"digest\":\"NEXT_HTTP_ERROR_FALLBACK;404\"}\nf:E{\"digest\":\"NEXT_HTTP_ERROR_FALLBACK;404\"}\n";
    assert!(is_flight_not_found(not_found));
    assert!(!is_flight_not_found("0:{\"ok\":true}\n"));

    assert_eq!(
        run_id_to_iso("20261216T211106Z").as_deref(),
        Some("2026-12-16T21:11:06.000Z")
    );
    assert_eq!(run_id_to_iso("not-a-run-id"), None);
    assert_eq!(run_id_to_iso(""), None);

    assert_eq!(normalize_param(None, "global"), "global");
    assert_eq!(normalize_param(Some("   ".to_string()), "72"), "72");
    assert_eq!(
        normalize_param(Some("".to_string()), "PLATINUM+"),
        "PLATINUM+"
    );
    assert_eq!(normalize_param(Some("  kr  ".to_string()), "global"), "kr");

    let now = now_iso();
    assert!(now.ends_with('Z'));
    assert!(chrono::DateTime::parse_from_rfc3339(&now).is_ok());
}
#[test]
fn http_request_builder_encodes_tier_plus_and_sets_required_headers() {
    let request = HTTP_CLIENT
        .get("https://op.gg/zh-cn/tft/meta-trends/comps")
        .query(&[
            ("region", "global"),
            ("tier", "PLATINUM+"),
            ("window", "72"),
        ])
        .build()
        .expect("build request");
    assert_eq!(
        request.url().query(),
        Some("region=global&tier=PLATINUM%2B&window=72")
    );
    // 默认请求头在客户端执行阶段附加，这里直接校验 default_headers() 的构造结果
    let headers = default_headers();
    assert_eq!(
        headers.get(USER_AGENT).and_then(|v| v.to_str().ok()),
        Some(USER_AGENT_VALUE)
    );
    assert_eq!(
        headers.get(ACCEPT_LANGUAGE).and_then(|v| v.to_str().ok()),
        Some("zh-CN,zh;q=0.9")
    );
    assert_eq!(headers.get("rsc").and_then(|v| v.to_str().ok()), Some("1"));

    // 英雄 key 作为单个路径段编码
    assert_eq!(
        champion_detail_url("DA 19/Ahri").unwrap(),
        "https://op.gg/zh-cn/tft/meta-trends/champion/DA%2019%2FAhri"
    );
    assert_eq!(
        champion_detail_url("DA_19_Ahri").unwrap(),
        "https://op.gg/zh-cn/tft/meta-trends/champion/DA_19_Ahri"
    );

    // 装备 key 作为单个路径段编码；详情查询参数 tier 的 + 编码为 %2B
    assert_eq!(
        item_detail_url("DA 19/Collector").unwrap(),
        "https://op.gg/zh-cn/tft/meta-trends/item/DA%2019%2FCollector"
    );
    assert_eq!(
        item_detail_url("DA_Artifact_GoldCollector").unwrap(),
        "https://op.gg/zh-cn/tft/meta-trends/item/DA_Artifact_GoldCollector"
    );
    let item_request = HTTP_CLIENT
        .get(item_detail_url("DA_Artifact_GoldCollector").unwrap())
        .query(&[("region", "global"), ("tier", "DIAMOND+")])
        .build()
        .expect("build item detail request");
    assert_eq!(
            item_request.url().as_str(),
            "https://op.gg/zh-cn/tft/meta-trends/item/DA_Artifact_GoldCollector?region=global&tier=DIAMOND%2B"
        );
}
