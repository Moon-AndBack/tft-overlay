use std::future::Future;
use std::time::Duration;

use serde_json::{json, Value};

use super::*;
/// live 测试专用：要求拿到直连结果（`fromCache == false`）。遇网络抖动时重新调用命令（最多 3 轮）。
async fn live_fresh_call<F, Fut>(label: &str, mut call: F) -> Value
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<Value, String>>,
{
    let mut last_state = String::from("无结果");
    for round in 1..=3 {
        match call().await {
            Ok(value) => {
                if value["cache"]["fromCache"] == json!(false) {
                    return value;
                }
                last_state = format!("cache={}", value["cache"]);
                println!("[live] {label}: 第 {round} 轮未直连成功（{last_state}），重新尝试");
            }
            Err(err) => {
                last_state = format!("Err={err}");
                println!("[live] {label}: 第 {round} 轮失败（{err}），重新尝试");
            }
        }
        if round < 3 {
            tokio::time::sleep(Duration::from_millis(800)).await;
        }
    }
    panic!("[live] {label}: 连续 3 轮未能直连成功（最后一次: {last_state}）");
}
#[tokio::test]
async fn live_item_champions_da_infinity_edge() {
    let started = std::time::Instant::now();
    let value = live_fresh_call("opgg_item_champions(DA_InfinityEdge)", || {
        opgg_item_champions("DA_InfinityEdge".to_string())
    })
    .await;

    assert_eq!(value["itemKey"], json!("DA_InfinityEdge"));
    assert_eq!(value["meta"]["source"], json!("opgg-mcp"));
    let fetched_at = value["meta"]["fetchedAt"]
        .as_str()
        .expect("meta.fetchedAt 应为字符串");
    assert!(
        chrono::DateTime::parse_from_rfc3339(fetched_at).is_ok(),
        "meta.fetchedAt 不是 RFC3339: {fetched_at}"
    );
    assert_eq!(value["cache"]["fromCache"], json!(false));
    let cached_at = value["cache"]["cachedAt"]
        .as_str()
        .expect("直连成功后 cache.cachedAt 应为字符串");
    assert!(chrono::DateTime::parse_from_rfc3339(cached_at).is_ok());

    let champions = value["champions"].as_array().expect("champions 应为数组");
    assert!(!champions.is_empty(), "champions 不应为空");
    for champ in champions {
        let character_id = champ["characterId"]
            .as_str()
            .expect("characterId 应为字符串");
        assert!(!character_id.is_empty());
        assert!(
            champ["totalCount"].as_i64().is_some(),
            "totalCount: {champ}"
        );
        assert!(champ["winCount"].as_i64().is_some(), "winCount: {champ}");
        assert!(champ["top4Count"].as_i64().is_some(), "top4Count: {champ}");
        assert!(champ["winRate"].as_f64().is_some(), "winRate: {champ}");
        assert!(champ["top4Rate"].as_f64().is_some(), "top4Rate: {champ}");
        assert!(
            champ["avgPlacement"].as_f64().is_some(),
            "avgPlacement: {champ}"
        );
        assert_eq!(
            champ.as_object().map(|obj| obj.len()),
            Some(7),
            "输出字段数应为 7: {champ}"
        );
    }
    println!(
            "[live] opgg_item_champions(DA_InfinityEdge): champions={} first={} fetchedAt={} cachedAt={} ({} ms)",
            champions.len(),
            champions[0],
            fetched_at,
            cached_at,
            started.elapsed().as_millis()
        );
}
#[tokio::test]
async fn live_item_champions_invalid_key_returns_empty_list() {
    let started = std::time::Instant::now();
    let value = live_fresh_call("opgg_item_champions(__invalid__)", || {
        opgg_item_champions("__invalid__".to_string())
    })
    .await;

    assert_eq!(value["itemKey"], json!("__invalid__"));
    assert_eq!(value["meta"]["source"], json!("opgg-mcp"));
    assert_eq!(value["cache"]["fromCache"], json!(false));
    let champions = value["champions"].as_array().expect("champions 应为数组");
    assert!(
        champions.is_empty(),
        "无效 itemKey 应返回空数组而非 Err: {champions:?}"
    );
    assert!(value["meta"]["fetchedAt"].as_str().is_some());
    println!(
        "[live] opgg_item_champions(__invalid__): champions=0 fetchedAt={} ({} ms)",
        value["meta"]["fetchedAt"],
        started.elapsed().as_millis()
    );
}
