use reqwest::header::{ACCEPT, CONTENT_TYPE};
use serde_json::{json, Value};

use super::cache::attach_cache;
use super::normalize::{build_payload, normalize_champions};
use super::rpc::{extract_tool_result_text, mcp_headers, parse_rpc_body};
use super::SESSION_HEADER;
/// 2026-12-17 UTC 实测 `tft_list_champions_for_item`（item_id=DA_InfinityEdge）
/// 的 `result.content[0].text` 原文（19 条，约 2.9KB）。
const REAL_TOOL_TEXT: &str = r#"[{"characterId":"DA_Jhin19","totalCount":394836,"winCount":66084,"top4Count":231160,"winRate":0.1674,"top4Rate":0.5855,"avgPlacement":4.03},{"characterId":"DA_Jinx19","totalCount":269875,"winCount":36096,"top4Count":148722,"winRate":0.1338,"top4Rate":0.5511,"avgPlacement":4.22},{"characterId":"DA_Draven19","totalCount":221702,"winCount":37907,"top4Count":127828,"winRate":0.171,"top4Rate":0.5766,"avgPlacement":4.07},{"characterId":"DA_Ashe19","totalCount":217913,"winCount":27133,"top4Count":135848,"winRate":0.1245,"top4Rate":0.6234,"avgPlacement":3.93},{"characterId":"DA_Xayah19","totalCount":188070,"winCount":30485,"top4Count":90277,"winRate":0.1621,"top4Rate":0.48,"avgPlacement":4.51},{"characterId":"DA_Zeri19","totalCount":185044,"winCount":34896,"top4Count":101849,"winRate":0.1886,"top4Rate":0.5504,"avgPlacement":4.17},{"characterId":"DA_Vayne19","totalCount":171456,"winCount":21029,"top4Count":100964,"winRate":0.1226,"top4Rate":0.5889,"avgPlacement":4.08},{"characterId":"DA_Viego19","totalCount":100733,"winCount":14845,"top4Count":58941,"winRate":0.1474,"top4Rate":0.5851,"avgPlacement":4.05},{"characterId":"DA_Senna19","totalCount":83922,"winCount":10312,"top4Count":41506,"winRate":0.1229,"top4Rate":0.4946,"avgPlacement":4.51},{"characterId":"DA_Aphelios19","totalCount":80200,"winCount":11598,"top4Count":47363,"winRate":0.1446,"top4Rate":0.5906,"avgPlacement":4.02},{"characterId":"DA_MissFortune19","totalCount":76037,"winCount":17565,"top4Count":46647,"winRate":0.231,"top4Rate":0.6135,"avgPlacement":3.82},{"characterId":"DA_Kaisa19","totalCount":71444,"winCount":7386,"top4Count":34141,"winRate":0.1034,"top4Rate":0.4779,"avgPlacement":4.6},{"characterId":"DA_Graves19","totalCount":64042,"winCount":9478,"top4Count":40378,"winRate":0.148,"top4Rate":0.6305,"avgPlacement":3.87},{"characterId":"DA_Pyke19","totalCount":52900,"winCount":8996,"top4Count":36265,"winRate":0.1701,"top4Rate":0.6855,"avgPlacement":3.59},{"characterId":"DA_Tristana19","totalCount":44737,"winCount":7063,"top4Count":25952,"winRate":0.1579,"top4Rate":0.5801,"avgPlacement":4.07},{"characterId":"DA_Yone19","totalCount":43059,"winCount":5654,"top4Count":23739,"winRate":0.1313,"top4Rate":0.5513,"avgPlacement":4.25},{"characterId":"DA_Yasuo19","totalCount":39268,"winCount":6159,"top4Count":23136,"winRate":0.1568,"top4Rate":0.5892,"avgPlacement":4.03},{"characterId":"DA_Renekton19","totalCount":39248,"winCount":3160,"top4Count":22141,"winRate":0.0805,"top4Rate":0.5641,"avgPlacement":4.24},{"characterId":"DA_Smeech19","totalCount":26603,"winCount":9318,"top4Count":22452,"winRate":0.3503,"top4Rate":0.844,"avgPlacement":2.64}]"#;
fn approx(actual: &Value, expected: f64) {
    let got = actual.as_f64().unwrap_or(f64::NAN);
    assert!(
        (got - expected).abs() < 1e-9,
        "expected {expected}, got {got} ({actual})"
    );
}
#[test]
fn normalize_champions_real_fixture() {
    let raw: Value = serde_json::from_str(REAL_TOOL_TEXT).expect("真实样例应为合法 JSON 数组");
    let champions = normalize_champions(&raw).unwrap();

    assert_eq!(champions.len(), 19, "真实样例应归一化为 19 条");
    assert_eq!(
        champions[0],
        json!({
            "characterId": "DA_Jhin19",
            "totalCount": 394836,
            "winCount": 66084,
            "top4Count": 231160,
            "winRate": 0.1674,
            "top4Rate": 0.5855,
            "avgPlacement": 4.03,
        })
    );
    approx(&champions[0]["winRate"], 0.1674);
    approx(&champions[0]["top4Rate"], 0.5855);
    approx(&champions[0]["avgPlacement"], 4.03);
    assert_eq!(champions[18]["characterId"], json!("DA_Smeech19"));
    approx(&champions[18]["avgPlacement"], 2.64);

    let expected_keys = [
        "avgPlacement",
        "characterId",
        "top4Count",
        "top4Rate",
        "totalCount",
        "winCount",
        "winRate",
    ];
    let mut totals = Vec::with_capacity(champions.len());
    for champ in &champions {
        let obj = champ.as_object().expect("归一化条目应为对象");
        let mut keys: Vec<&str> = obj.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, expected_keys, "输出字段应固定为 7 个: {champ}");
        assert!(champ["characterId"]
            .as_str()
            .map(|s| !s.is_empty())
            .unwrap_or(false));
        let total = champ["totalCount"].as_i64().expect("totalCount 应为整数");
        assert!(champ["winCount"].as_i64().is_some());
        assert!(champ["top4Count"].as_i64().is_some());
        assert!(champ["winRate"].as_f64().is_some());
        assert!(champ["top4Rate"].as_f64().is_some());
        assert!(champ["avgPlacement"].as_f64().is_some());
        totals.push(total);
    }
    assert!(
        totals.windows(2).all(|pair| pair[0] >= pair[1]),
        "应保持源 totalCount 降序: {totals:?}"
    );
}
#[test]
fn normalize_champions_robust_edge_cases() {
    // 空数组是成功响应
    assert_eq!(
        normalize_champions(&json!([])).unwrap(),
        Vec::<Value>::new()
    );

    // 顶层不是数组 → Err（可触发缓存回退）
    let err = normalize_champions(&json!({"champions": []})).unwrap_err();
    assert!(err.contains("不是数组"), "unexpected: {err}");

    let raw = json!([
        {
            "characterId": "DA_Jhin19",
            "totalCount": 100,
            "winCount": 10,
            "top4Count": 50,
            "winRate": 0.2,
            "top4Rate": 0.6,
            "avgPlacement": 4.1
        },
        { "characterId": "   ", "totalCount": 999 },
        { "totalCount": 999 },
        "oops",
        null,
        {
            "characterId": "DA_StrNum",
            "totalCount": "12",
            "winCount": 3.6,
            "winRate": "0.25",
            "top4Rate": "NaN",
            "avgPlacement": null
        },
        { "characterId": "DA_MissingStats" }
    ]);
    let champions = normalize_champions(&raw).unwrap();
    assert_eq!(champions.len(), 3, "无效条目应被跳过: {champions:?}");
    assert_eq!(champions[0]["characterId"], json!("DA_Jhin19"));
    assert_eq!(
        champions[1],
        json!({
            "characterId": "DA_StrNum",
            "totalCount": 12,
            "winCount": 4,
            "top4Count": 0,
            "winRate": 0.25,
            "top4Rate": 0.0,
            "avgPlacement": 0.0,
        })
    );
    assert_eq!(
        champions[2],
        json!({
            "characterId": "DA_MissingStats",
            "totalCount": 0,
            "winCount": 0,
            "top4Count": 0,
            "winRate": 0.0,
            "top4Rate": 0.0,
            "avgPlacement": 0.0,
        })
    );
}
#[test]
fn payload_and_cache_shape_match_contract() {
    let payload = build_payload("DA_InfinityEdge", Vec::new(), "2026-12-17T08:00:00.000Z");
    assert_eq!(
        payload,
        json!({
            "itemKey": "DA_InfinityEdge",
            "champions": [],
            "meta": { "source": "opgg-mcp", "fetchedAt": "2026-12-17T08:00:00.000Z" },
        })
    );
    let with_cache = attach_cache(payload, false, Some("2026-12-17T08:00:01.000Z"));
    assert_eq!(
        with_cache["cache"],
        json!({ "fromCache": false, "cachedAt": "2026-12-17T08:00:01.000Z" })
    );
    assert_eq!(with_cache["meta"]["source"], json!("opgg-mcp"));
    assert_eq!(with_cache["champions"], json!([]));
    let without = attach_cache(
        build_payload("DA_InfinityEdge", Vec::new(), "2026-12-17T08:00:00.000Z"),
        false,
        None,
    );
    assert_eq!(
        without["cache"],
        json!({ "fromCache": false, "cachedAt": null })
    );
}
#[test]
fn extract_tool_result_and_rpc_errors() {
    let rpc = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "result": { "content": [{ "type": "text", "text": REAL_TOOL_TEXT }] }
    });
    assert_eq!(extract_tool_result_text(&rpc).unwrap(), REAL_TOOL_TEXT);

    // 提取 → 二次 parse → 归一化全链路
    let raw: Value = serde_json::from_str(extract_tool_result_text(&rpc).unwrap().trim()).unwrap();
    assert_eq!(normalize_champions(&raw).unwrap().len(), 19);

    // 真实空数组响应（无效 itemKey）
    let empty_rpc = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "result": { "content": [{ "type": "text", "text": "[]" }] }
    });
    let empty_raw: Value =
        serde_json::from_str(extract_tool_result_text(&empty_rpc).unwrap()).unwrap();
    assert_eq!(
        normalize_champions(&empty_raw).unwrap(),
        Vec::<Value>::new()
    );

    // JSON-RPC error
    let rpc_err = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "error": { "code": -32602, "message": "Invalid params" }
    });
    let err = extract_tool_result_text(&rpc_err).unwrap_err();
    assert!(err.contains("Invalid params"), "unexpected: {err}");
    assert!(err.contains("-32602"), "unexpected: {err}");

    // MCP 工具错误标记 isError
    let tool_err = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "result": { "isError": true, "content": [{ "type": "text", "text": "item not found" }] }
    });
    let err = extract_tool_result_text(&tool_err).unwrap_err();
    assert!(err.contains("item not found"), "unexpected: {err}");

    // 缺字段
    let missing = json!({ "jsonrpc": "2.0", "id": 2, "result": { "content": [] } });
    assert!(extract_tool_result_text(&missing)
        .unwrap_err()
        .contains("content[0].text"));
    let no_result = json!({ "jsonrpc": "2.0", "id": 2 });
    assert!(extract_tool_result_text(&no_result)
        .unwrap_err()
        .contains("缺少 result"));
}
#[test]
fn parse_rpc_body_handles_json_and_sse() {
    let json_body = r#"{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18"}}"#;
    let parsed = parse_rpc_body("application/json", json_body).unwrap();
    assert_eq!(parsed["result"]["protocolVersion"], json!("2025-06-18"));

    let sse = r#"event: message
data: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}

event: message
data: {"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"[]"}]}}

"#;
    let parsed = parse_rpc_body("text/event-stream; charset=utf-8", sse).unwrap();
    assert_eq!(parsed["id"], json!(2));
    assert_eq!(parsed["result"]["content"][0]["text"], json!("[]"));

    let sse_crlf = "data: {\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"ok\":true}}\r\n\r\n";
    assert_eq!(
        parse_rpc_body("text/event-stream", sse_crlf).unwrap()["result"]["ok"],
        json!(true)
    );

    assert!(parse_rpc_body("application/json", "")
        .unwrap_err()
        .contains("空响应"));
    assert!(parse_rpc_body("application/json", "<html>bad</html>")
        .unwrap_err()
        .contains("不是合法 JSON"));
    assert!(parse_rpc_body("text/event-stream", "data: not-json\n\n")
        .unwrap_err()
        .contains("事件流"));
}
#[test]
fn mcp_headers_set_protocol_and_optional_session() {
    let headers = mcp_headers(None).unwrap();
    assert_eq!(
        headers.get(CONTENT_TYPE).unwrap().to_str().unwrap(),
        "application/json"
    );
    assert_eq!(
        headers.get(ACCEPT).unwrap().to_str().unwrap(),
        "application/json, text/event-stream"
    );
    assert_eq!(
        headers
            .get("MCP-Protocol-Version")
            .unwrap()
            .to_str()
            .unwrap(),
        "2025-06-18"
    );
    assert!(headers.get(SESSION_HEADER).is_none());

    let headers = mcp_headers(Some("session-123")).unwrap();
    assert_eq!(
        headers.get(SESSION_HEADER).unwrap().to_str().unwrap(),
        "session-123"
    );
}
