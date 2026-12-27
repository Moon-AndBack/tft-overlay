use std::collections::BTreeMap;
use std::future::Future;

use serde_json::{json, Value};

use super::augments::op_tier_rank;
use super::*;
/// 直播测试专用：要求拿到直连结果（`fromCache == false`）。源站流式响应偶发变慢，
/// 命令内部已有 1 次重试；若单轮仍回退到缓存/失败，则重新调用命令（最多 3 轮）再判定。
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
    }
    panic!("[live] {label}: 连续 3 轮未能直连成功（最后一次: {last_state}）");
}
#[tokio::test]
async fn live_all_six_commands_smoke() {
    // 1. opgg_comps(None, None, None, None, None)
    let step = std::time::Instant::now();
    let comps = live_fresh_call("opgg_comps", || opgg_comps(None, None, None, None, None)).await;
    assert_eq!(
        comps["cache"]["fromCache"],
        json!(false),
        "comps 应为直连结果: {:?}",
        comps["cache"]
    );
    assert!(comps["cache"]["cachedAt"].as_str().is_some());
    assert_eq!(comps["meta"]["region"], json!("global"));
    assert_eq!(comps["meta"]["tier"], json!("PLATINUM+"));
    assert_eq!(comps["meta"]["window"], json!("72"));
    assert!(comps["meta"]["patch"]
        .as_str()
        .map(|s| !s.is_empty())
        .unwrap_or(false));
    assert!(comps["meta"]["updatedAt"].as_str().is_some());
    let comp_list = comps["comps"].as_array().expect("comps 应为数组");
    assert!(!comp_list.is_empty(), "comps 不应为空");
    let mut tier_counts: BTreeMap<String, usize> = BTreeMap::new();
    for comp in comp_list {
        assert!(!comp["id"].as_str().unwrap().is_empty());
        let tier = comp["tier"]
            .as_str()
            .expect("comp.tier 应为字符串")
            .to_string();
        assert!(["OP", "S", "A", "B", "C", "D", "?"].contains(&tier.as_str()));
        // rank 保留 op.gg integratedTier.rank（数字；缺失为 0），前端不展示
        assert!(comp["rank"].as_i64().unwrap_or(-1) >= 0);
        *tier_counts.entry(tier).or_insert(0) += 1;
    }
    println!(
            "[live] opgg_comps: comps={} tiers={:?} patch={} artifactVersion={} runId={} updatedAt={} gameCount={} ({} ms)",
            comp_list.len(),
            tier_counts,
            comps["meta"]["patch"],
            comps["meta"]["artifactVersion"],
            comps["meta"]["runId"],
            comps["meta"]["updatedAt"],
            comps["meta"]["gameCount"],
            step.elapsed().as_millis()
        );

    // 2. opgg_comp_detail（取列表第一个阵容的 id）
    let first_id = comp_list[0]["id"].as_str().unwrap().to_string();
    let step = std::time::Instant::now();
    let detail = live_fresh_call("opgg_comp_detail", || {
        opgg_comp_detail(first_id.clone(), None, None, None, None, None)
    })
    .await;
    assert_eq!(
        detail["cache"]["fromCache"],
        json!(false),
        "comp_detail 应为直连结果: {:?}",
        detail["cache"]
    );
    assert_eq!(detail["comp"]["id"], json!(first_id));
    assert!(!detail["comp"]["units"].as_array().unwrap().is_empty());
    assert_eq!(detail["positioning"]["columns"], json!(7));
    assert_eq!(detail["positioning"]["rows"], json!(4));
    let pos_available = detail["positioning"]["available"].as_bool().unwrap();
    let pos_units = detail["positioning"]["units"].as_array().unwrap();
    if pos_available {
        assert!(!pos_units.is_empty());
    } else {
        assert!(pos_units.is_empty());
    }
    println!(
            "[live] opgg_comp_detail({first_id}): name={} tier={} rank={} units={} traits={} positioning.available={} positioning.units={} gameCount={} ({} ms)",
            detail["comp"]["name"],
            detail["comp"]["tier"],
            detail["comp"]["rank"],
            detail["comp"]["units"].as_array().unwrap().len(),
            detail["comp"]["traits"].as_array().unwrap().len(),
            detail["positioning"]["available"],
            pos_units.len(),
            detail["meta"]["gameCount"],
            step.elapsed().as_millis()
        );

    // 3. opgg_champions(None)
    let step = std::time::Instant::now();
    let champions = live_fresh_call("opgg_champions", || opgg_champions(None)).await;
    assert_eq!(
        champions["cache"]["fromCache"],
        json!(false),
        "champions 应为直连结果: {:?}",
        champions["cache"]
    );
    let champion_list = champions["champions"]
        .as_array()
        .expect("champions 应为数组");
    assert!(!champion_list.is_empty(), "champions 不应为空");
    let first_key = champion_list[0]["key"].as_str().unwrap().to_string();
    println!(
        "[live] opgg_champions: champions={} version={} first={} ({}) ({} ms)",
        champion_list.len(),
        champions["meta"]["version"],
        first_key,
        champion_list[0]["name"],
        step.elapsed().as_millis()
    );

    // 4. opgg_champion_detail（取英雄列表第一个 key）
    let step = std::time::Instant::now();
    let champion_detail = live_fresh_call("opgg_champion_detail", || {
        opgg_champion_detail(first_key.clone(), None, None)
    })
    .await;
    assert_eq!(
        champion_detail["cache"]["fromCache"],
        json!(false),
        "champion_detail 应为直连结果: {:?}",
        champion_detail["cache"]
    );
    assert_eq!(champion_detail["champion"]["key"], json!(first_key));
    assert_eq!(
        champion_detail["champion"]["stats"],
        champion_detail["stats"]
    );
    let builds = champion_detail["builds"].as_array().unwrap();
    let singles = champion_detail["singleItems"].as_array().unwrap();
    assert!(!builds.is_empty(), "builds 不应为空");
    assert!(!singles.is_empty(), "singleItems 不应为空");
    println!(
            "[live] opgg_champion_detail({first_key}): version={} totalCount={} winRate={} builds={} singleItems={} ({} ms)",
            champion_detail["meta"]["version"],
            champion_detail["stats"]["totalCount"],
            champion_detail["stats"]["winRate"],
            builds.len(),
            singles.len(),
            step.elapsed().as_millis()
        );

    // 5. opgg_augments()
    let step = std::time::Instant::now();
    let augments = live_fresh_call("opgg_augments", || opgg_augments()).await;
    assert_eq!(
        augments["cache"]["fromCache"],
        json!(false),
        "augments 应为直连结果: {:?}",
        augments["cache"]
    );
    let augment_list = augments["augments"].as_array().expect("augments 应为数组");
    assert!(!augment_list.is_empty(), "augments 不应为空");
    let mut augment_tiers: BTreeMap<String, usize> = BTreeMap::new();
    for augment in augment_list {
        let op_tier = augment["opTier"].as_str().unwrap();
        assert!(op_tier_rank(op_tier).is_some(), "非法 opTier: {op_tier}");
        *augment_tiers.entry(op_tier.to_string()).or_insert(0) += 1;
    }
    println!(
        "[live] opgg_augments: augments={} version={} tiers={:?} ({} ms)",
        augment_list.len(),
        augments["meta"]["version"],
        augment_tiers,
        step.elapsed().as_millis()
    );

    // 6. opgg_items_guide()
    let step = std::time::Instant::now();
    let items = live_fresh_call("opgg_items_guide", || opgg_items_guide()).await;
    assert_eq!(
        items["cache"]["fromCache"],
        json!(false),
        "items_guide 应为直连结果: {:?}",
        items["cache"]
    );
    let item_list = items["items"].as_array().expect("items 应为数组");
    let component_list = items["components"].as_array().expect("components 应为数组");
    assert!(!item_list.is_empty(), "items 不应为空");
    assert!(!component_list.is_empty(), "components 不应为空");
    assert!(component_list
        .iter()
        .all(|c| c["category"] == json!("component")));
    println!(
        "[live] opgg_items_guide: items={} components={} version={} first={} ({} ms)",
        item_list.len(),
        component_list.len(),
        items["meta"]["version"],
        item_list[0]["key"],
        step.elapsed().as_millis()
    );

    // 7. 不存在的 deckId：源站返回 404 flight → Err("未找到该阵容...")；若恰好有历史缓存则允许回退
    let missing = opgg_comp_detail(
        "c0000000000000000000000000000000".to_string(),
        None,
        None,
        None,
        None,
        None,
    )
    .await;
    match missing {
        Err(err) => {
            assert!(err.contains("未找到该阵容"), "unexpected error: {err}");
            println!("[live] opgg_comp_detail(unknown): Err={err}");
        }
        Ok(value) => {
            assert_eq!(value["cache"]["fromCache"], json!(true));
            println!("[live] opgg_comp_detail(unknown): 命中历史缓存 fromCache=true");
        }
    }
}
#[tokio::test]
async fn live_item_stats_smoke() {
    let step = std::time::Instant::now();
    let stats = live_fresh_call("opgg_item_stats", || opgg_item_stats(None, None)).await;
    assert_eq!(
        stats["cache"]["fromCache"],
        json!(false),
        "item_stats 应为直连结果: {:?}",
        stats["cache"]
    );
    assert!(stats["cache"]["cachedAt"].as_str().is_some());
    assert_eq!(stats["meta"]["region"], json!("global"));
    assert_eq!(stats["meta"]["tier"], json!("PLATINUM+"));
    assert!(stats["meta"]["version"]
        .as_str()
        .map(|s| !s.is_empty())
        .unwrap_or(false));
    let items = stats["items"].as_array().expect("items 应为数组");
    assert!(!items.is_empty(), "items 不应为空");
    let mut categories: BTreeMap<String, usize> = BTreeMap::new();
    for item in items {
        assert!(!item["key"].as_str().unwrap_or("").is_empty());
        assert!(!item["name"].as_str().unwrap_or("").is_empty());
        assert!(!item["category"].as_str().unwrap_or("").is_empty());
        assert!(item["avgPlacement"].is_number(), "avgPlacement 应为数值");
        assert!(item["winRate"].is_number(), "winRate 应为数值");
        assert!(item["top4Rate"].is_number(), "top4Rate 应为数值");
        assert!(item["champions"].is_array(), "champions 应为数组");
        let category = item["category"].as_str().unwrap().to_string();
        *categories.entry(category).or_insert(0) += 1;
    }
    assert!(categories.get("core").copied().unwrap_or(0) > 0);
    println!(
        "[live] opgg_item_stats: items={} version={} season={} categories={:?} ({} ms)",
        items.len(),
        stats["meta"]["version"],
        stats["meta"]["season"],
        categories,
        step.elapsed().as_millis()
    );
}
#[tokio::test]
async fn live_item_detail_smoke() {
    let step = std::time::Instant::now();
    let detail = live_fresh_call("opgg_item_detail", || {
        opgg_item_detail(
            "DA_Artifact_GoldCollector".to_string(),
            None,
            Some("DIAMOND+".to_string()),
        )
    })
    .await;
    assert_eq!(
        detail["cache"]["fromCache"],
        json!(false),
        "item_detail 应为直连结果: {:?}",
        detail["cache"]
    );
    assert!(detail["cache"]["cachedAt"].as_str().is_some());
    assert_eq!(detail["itemKey"], json!("DA_Artifact_GoldCollector"));
    assert_eq!(detail["item"]["key"], json!("DA_Artifact_GoldCollector"));
    assert!(!detail["item"]["name"].as_str().unwrap_or("").is_empty());
    assert!(!detail["item"]["description"]
        .as_str()
        .unwrap_or("")
        .is_empty());
    assert!(
        detail["item"]["components"].is_array(),
        "item.components 应为数组"
    );
    assert_eq!(detail["meta"]["region"], json!("global"));
    assert_eq!(detail["meta"]["tier"], json!("DIAMOND+"));
    assert!(detail["meta"]["version"]
        .as_str()
        .map(|s| !s.is_empty())
        .unwrap_or(false));
    assert!(detail["meta"]["season"].is_i64(), "meta.season 应为整数");
    for key in ["totalCount", "winCount", "top4Count"] {
        assert!(detail["stats"][key].is_i64(), "stats.{key} 应为整数");
    }
    for key in ["avgPlacement", "winRate", "top4Rate"] {
        assert!(detail["stats"][key].is_number(), "stats.{key} 应为数值");
    }
    let champions = detail["champions"].as_array().expect("champions 应为数组");
    assert!(!champions.is_empty(), "champions 不应为空");
    for champion in champions {
        assert!(!champion["key"].as_str().unwrap_or("").is_empty());
        assert!(!champion["characterId"].as_str().unwrap_or("").is_empty());
        assert!(
            !champion["name"].as_str().unwrap_or("").is_empty(),
            "champion.name 不应为空: {champion}"
        );
        assert!(
            champion["imageUrl"]
                .as_str()
                .unwrap_or("")
                .starts_with("https://"),
            "champion.imageUrl 应为 https 链接: {champion}"
        );
        for key in [
            "totalCount",
            "winCount",
            "top4Count",
            "avgPlacement",
            "winRate",
            "top4Rate",
        ] {
            assert!(
                champion[key].is_number(),
                "champion.{key} 应为数值: {}",
                champion[key]
            );
        }
    }
    println!(
            "[live] opgg_item_detail(DA_Artifact_GoldCollector): name={} champions={} version={} season={} totalCount={} ({} ms)",
            detail["item"]["name"],
            champions.len(),
            detail["meta"]["version"],
            detail["meta"]["season"],
            detail["stats"]["totalCount"],
            step.elapsed().as_millis()
        );

    // 非法 itemKey：真实响应为 HTTP 200 flight 内含 404 回退 → 中文 Err（且不写缓存）
    let invalid = opgg_item_detail(
        "__invalid__".to_string(),
        None,
        Some("DIAMOND+".to_string()),
    )
    .await;
    match invalid {
        Err(err) => {
            assert!(
                err.contains("未找到该装备（itemKey=__invalid__）"),
                "unexpected error: {err}"
            );
            println!("[live] opgg_item_detail(__invalid__): Err={err}");
        }
        Ok(value) => panic!("__invalid__ 不应返回成功: {}", value["cache"]),
    }
}
