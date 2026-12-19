# opgg.rs 实现备注（op.gg 中文站解析要点与字段映射）

> 对应实现：`src-tauri/src/opgg.rs`；接口契约：`docs/api-contract.md`（未改动）。
> 实测样本：`src-tauri/tests/fixtures/*.txt`（2026-12-16 UTC 抓取的真实 RSC 响应，供离线单测使用）。

## 1. HTTP 抓取

- 基础地址：`https://op.gg/zh-cn/tft/meta-trends/`；图鉴：`https://op.gg/zh-cn/tft/game-guide/items`。
- 首次请求会返回 `307` 并 `location` 追加 `_rsc` 查询参数（同时 `set-cookie: _ol=zh_CN`）。**不需要 Cookie**，跟随同站重定向即可拿到 `200 text/x-component`；`reqwest` 默认重定向策略会自动处理（最多 10 次）。
- 必需请求头：`User-Agent`（Chrome 131 桌面 UA）、`Accept-Language: zh-CN,zh;q=0.9`、`RSC: 1`。未带 `Accept`，实测与裸 curl 一致且稳定。
- 查询参数一律用 `reqwest` 的 `.query(&[...])` 编码：`tier=PLATINUM+` 实际发送为 `tier=PLATINUM%2B`（单测 `http_request_builder_encodes_tier_plus_and_sets_required_headers` 校验）。
- 客户端：`LazyLock<reqwest::Client>` 全局复用；`connect_timeout = 15s`、总 `timeout = 90s`；固定 `.http1_only()`（CloudFront 对 HTTP/1.1 流式响应稳定；使用默认 h2 时曾出现大响应两次均卡到超时）。
- 重试：超时 / 网络错误 / 5xx / 429 / 空响应 / 误返回 HTML 时等待 600ms 重试 1 次；4xx 不重试。
- 源站流式传输速度波动较大（实测同一接口 0.5s ~ 60s 不等），超时预算因此取 90s。
- 英雄详情路径把 `championKey` 作为单个路径段用 `Url::path_segments_mut().push(key)` 编码。

## 2. RSC flight 解析

- 响应按行 `<hex-id>:<payload>`；仅保留行 id 全为十六进制且负载可整体 `serde_json::from_str` 成功的行（`1:"$Sreact.fragment"` 这类 JSON 字符串行也保留）。`:HL[...]`、`I[...]`、`E{...}` 等非 JSON 行忽略。
- 目标数据均在单行合法 JSON 中，通过**对象谓词**在行树中定位，不依赖固定路径：
  - 阵容列表/详情的 `payload`：含 `tables{champions,items,traits}` 且 `value{comps,generation}` 的对象。
  - 阵容详情：含 `initialDetail.data.comp` 的对象（即页面 props 对象；同对象内通常还有 `payload`，详情响应的 `payload` 与列表响应相同，含 `tables` 与带 `integratedTier` 的 `comps`）。若同对象没有 `payload`，则退回在全部行中搜索。
  - 英雄列表：`tab=="champion"`、有 `context`、`metadata.champions[]`、`champions[]`。
  - 强化符文：`tab=="augments"`、有 `context`、`metadata.augments[]`、`augments[]`。
  - 装备图鉴：`tab=="items"`、有 `version`、`items[]`（数据在 `data` 对象内）。
  - 英雄详情：某对象含 `detail`，且 `detail.data` 为对象、`detail.builds` 为数组（主数据在行 id `99` 的 `[3].children[3].detail`）。
- RSC 引用 `$<row-id>:<seg>:<seg>...`（如 `$f:1:2:props:children:props:initialDetail:data:...`、`$10:1:1:props:children:2:props:context`）：
  - 段为十进制数字 → 数组下标；段为 `props` 且当前是数组（React 元素元组 `["$", type, key, props]`）→ 取下标 3；其余为对象键。
  - 引用目标本身仍是引用时链式解析（深度上限 32）；`$undefined` → `null`；`$L...`（客户端模块引用）与无法解析的引用原样保留。
  - 详情类页面（阵容详情 1493 处、英雄详情 5 处顶层引用）整棵 `initialDetail` / `detail` 子树深度还原后再归一化。
  - 列表类页面（comps / champions / augments / items）的 payload 中，实际使用的字段无引用（comps 的 `tables.traits[].levels/champions` 有引用但本实现用不到），仍统一做深度还原以兜底。
- 不存在的 `deckId` / `championKey`：源站返回 HTTP 200 的 404 flight（`NEXT_HTTP_ERROR_FALLBACK;404`，无 `initialDetail` / `detail`），解析层识别后返回 `Err("未找到该阵容（deckId=…）")` / `Err("未找到该英雄（championKey=…）")`；若恰好存在该 key 的历史缓存仍按契约回退。

## 3. 各模块字段映射

### 3.1 阵容列表 / 详情（`opgg_comps` / `opgg_comp_detail`）

- 索引严格使用 `payload.tables`（`champions` 87 条 / `items` 36 条 / `traits` 86 条），不用 `payload.value.champions`(94) / `value.traits`(50)。
- 单位：`unit.champion`（下标）→ `tables.champions[i]` 取 `key/name/imageUrl/cost`；`unit.items[]`（下标）→ `tables.items[i]` 取 `{key,name,imageUrl}`（跳过越界下标）；`star` 缺省 1、`isCore` 缺省 false、`priority` 缺省 null、`role` 缺省 ""。
- 羁绊：`comp.traits[].trait`（下标）→ `tables.traits[i]` 取 `key/name/imageUrl`；`count` 取实例上的 `count`。
- **styleLevels 重复条目**：`tables.traits` 中同一 key 出现两次——前一半条目带内联 `styleLevels`（`[{min,style}]`），后一半（comps 实际引用的下标 10..85）通过 `$f:` 引用复用 `levels/champions`、**没有 `styleLevels`**。实现先按 key 汇总所有带 `styleLevels` 的条目，再按 key 取用；匹配规则：取满足 `min <= count` 的最大 `min` 对应字符串样式，匹配不到为 `""`（不透传数字 `style`）。
- `Comp.tier/rank` 只取 `integratedTier.{tier,rank}`；`stats` 深拷贝透传（含 `tier/score/pickRatePerLobby/smallSample` 等），并保证 `avgPlacement/winRate/top2Rate/top4Rate/pickRate/count/score` 存在（缺失时 `count=0`，其余 `0.0`）。
- `Comp.level`：源数据同时有 `level`（最终等级）与 `strategyLevel`（运营/搜牌等级），两者在 29/46 个阵容上不同。契约写“推荐等级（源 strategyLevel / level）”，本实现**优先 `level`，缺失再回退 `strategyLevel`**（详情 `guide.summary.level` 等于 `comp.level`，与最终等级口径一致）。如需改为优先 `strategyLevel`，只改 `build_comp` 中一行。
- `difficulty` / `priority` 保留源数字（整数或小数），缺失为 `null`。
- **详情 comp 缺少 `integratedTier`**：`initialDetail.data.comp` 的字段为 `id/labDeckId/name/cost/teamCode/units/flexUnits/traits/stats/strategyLevel/level/isReroll/difficulty`，没有 `integratedTier`。实现从同一响应的 `payload.value.comps` 找到同一阵容（按 `id == comp.id` / `deckId`，或 `labDeckId` 匹配）合并 `tier/rank`；找不到时回退 `("", 0)`（若 `comp` 自身带 `integratedTier` 则优先自身）。
- 详情 comp 的 `units[].items[]` 已是展开对象（部分为 RSC 引用，深度还原后完整）；`traits[]` 无内联 `styleLevels`（部分 `levels` 是引用），样式同样按 key 从 `tables.traits` 与 `units[].traits[]`（还原后带 `styleLevels`）汇总的映射匹配。
- 详情请求参数：`region/tier/window/deckId`。实测 `version`/`runId` 可省略且返回当前快照（响应内仍带 `generation`），契约 6.2 的详情路由也未要求，故不额外先抓列表填 `version/runId`（避免多一次请求与版本竞争）。
- 站位 `guide.positioning`：
  - 源字段 `{available, columns:7, rows:4, displayRowOrder:"front_to_back", units:[{unit:{key,name,...}, cell, sourceCell, sampleN, concentration, dispersed, displayOrder}]}`，`cell = row*7+col`（row 0 = 前排），与契约 7×4 行优先编号一致，直接透传。
  - 只输出 `cell` 为**严格整数**且在源棋盘范围内的样本（小数如 `2.5` 不四舍五入，直接丢弃）；`displayOrder` 升序（并列时按 concentration 降序、再按源顺序）。
  - 源 `available=false`、缺少 `guide.positioning` 或没有任何合法样本 → `{available:false, columns:7, rows:4, units:[]}`，不报错。
  - 若源棋盘尺寸/行序不同：`back_to_front` 翻转行，其他列数/行数按比例缩放到 7×4 并 clamp。
- `CompsMeta.updatedAt` 由 `generation.runId`（`YYYYMMDDTHHMMSSZ`）转换为 ISO 8601 UTC（如 `2026-12-16T21:11:06.000Z`）；解析失败为 null。`gameCount` 取 `payload.value.metadata.gameCount`，`newPatchAnalyzing` 缺省 false。`patch/artifactVersion/runId` 来自 `generation`，缺失为 null。`region/tier/window` 回显解析后的入参。
- 注意 `metadata.currentPatch`（如 `19.1c`）与 `generation.patch`（如 `19.2`）不同，契约明确 `CompsMeta.patch = generation.patch`。

### 3.2 英雄列表 / 详情（`opgg_champions` / `opgg_champion_detail`）

- 列表：`data.metadata.champions[]`（94 条，按源顺序）为主；`data.champions[]`（96 条）按 `key/characterId` 合并表现统计；排行里多出的 `Meep`、`TFT19_Seraphine` 不输出。找不到统计的英雄六项为 0。
- `Champion.imageUrl` 优先 `tileImageUrl`，缺失/空串回退 `imageUrl`，再缺省 `""`。
- `traits[]`：`key` / `imageUrl` 仅当源为非空字符串时才输出该字段（不输出 null）；`name` 始终输出（缺省 ""）。
- `ability` 仅取 `{name, description, imageUrl}`；源基础战斗属性 `stats{hp,damage,...}` 不进入契约 `stats`。
- `meta`：`patch=null`、`updatedAt=null`（源 `context` 无独立补丁/更新时间字段）；`version=context.version`（如 `19.1c`）；`region` 为解析后的入参。
- 详情：`detail = {status, data, champion, stats, recommendations, builds, positions, sectionStatus}`。
  - `champion` 取 `detail.champion`（缺失时回退在 `data.metadata.champions` 中按 key 查找）；`stats` 取 `detail.stats`（缺失时回退 `data.champions` 同 key 条目，再缺省全 0）；`champion.stats` 与顶层 `stats` 为同一对象拷贝。
  - `builds[]` ← `detail.builds[]`（717 条，每项 `itemNames` 长度 3），`singleItems[]` ← `detail.recommendations[]`（128 条，源 `itemNames` 长度均为 1；实现仅保留 `itemNames.len()==1` 的条目）。`data.recommendations` 在详情响应中为空数组，不使用。
  - `items[]` 由 `itemNames` 逐 key 在 `data.metadata.items[]`（175 条）中解析为 `{key,name,imageUrl}`；解析不到的 key 跳过，重复 key 保留；`itemCount` 等数值缺失按 0。
  - `positions` 详情响应中为空数组，不属契约返回内容。

### 3.3 强化符文（`opgg_augments`）

- `data.metadata.augments[]`（345 条，`key/name/description/imageUrl/tier`）与 `data.augments[]`（349 条，`key/opTier/sourceVersion`）按 key 合并；仅输出 key 在 metadata 中且 `opTier ∈ {OP,S,A,B,C}`（大小写敏感）的条目 → 实测 333 条（metadata-only 12、rank-only 16 被排除；非法 opTier 无）。
- 排序：`OP > S > A > B > C`，同档保持排行源顺序（稳定排序）。
- `rarity` 取 `metadata.tier`（`silver/gold/prismatic`）。没有胜率/选取率字段。
- `meta.version = data.context.version`（`19.1c`）；`patch/updatedAt = null`。

### 3.4 装备图鉴（`opgg_items_guide`）

- 数据在 `tab=="items"` 的 `data` 对象：`{version:"19.2", season:19, items[175], ...}`；该页没有 `metadata.items`。
- 两遍处理：先按 `key → {key,name,imageUrl}` 建索引，再对每件装备把 `compositions[]`（基础件 key 数组）按顺序解析为 `ItemRef[]`——重复项保留（如 `DA_BlueBuff` → 两个 `DA_Component_TearOfTheGoddess`），无法解析的 key 跳过，`compositions` 缺失/为空 → `[]`。
- `components` = `category === "component"` 的同一批对象（10 件：BFSword/ChainVest/FryingPan/GiantsBelt/NeedlesslyLargeRod/NegatronCloak/RecurveBow/SparringGloves/Spatula/TearOfTheGoddess）。
- 分类分布（fixture）：core 39、radiant 36、emblem 22、artifact 32、misc 12、support 4、component 10、synergy 20。源 `isUncraftable` 当前全部为 false，缺失按 false。
- `meta.version = data.version`（字符串 `"19.2"`；若源为数字则转字符串）；`patch/updatedAt = null`。

## 4. 缓存与回退

- 目录：`resolve_cache_dir(LOCALAPPDATA, APPDATA, cwd)` → `<base>/tft-overlay/cache`；依次回退 `LOCALAPPDATA` → `APPDATA` → 当前工作目录（空字符串视同缺失，风格与 `local.rs` 一致）。
- 键（模块 + 补齐默认值后的查询参数 + 详情实体 id；**不含版本、不含 count 等易变字段**）：
  - `comps:{region}:{tier}:{window}`
  - `comp-detail:{region}:{tier}:{window}:{deckId}`
  - `champions:{region}`
  - `champion-detail:{championKey}:{region}:{tier}`
  - `augments`
  - `items-guide`
- 文件名：`{module}_{fnv1a64(key):016x}.json`（FNV-1a 64 位、自实现零依赖，避免路径非法字符与 DefaultHasher 跨版本不确定性）。
- 内容：`{ "cachedAt": "<ISO 8601 UTC>", "payload": { ...完整返回结构，不含 cache 字段... } }`，紧凑 JSON + 换行、UTF-8 中文不转义。
- 写入：先写同目录 `<file>.tmp` → `write_all` → `sync_all` → `rename` 覆盖；失败清理 `.tmp`；进程内 `Mutex` 串行化写入。缓存写失败不影响直连结果（`fromCache:false, cachedAt:null`）。
- 回退：抓取/解析/未找到等任何失败 → `read_cache` 命中则返回缓存 payload 并附加 `cache:{fromCache:true, cachedAt:原缓存写入时间}`（不是回退时刻）；未命中才返回 `Err`（普通失败为 `"{动作}失败且无可用缓存: {原因}"`，未找到类直接透出 `"未找到…"`）。损坏/缺字段/空 cachedAt 的缓存文件视为无缓存。
- 因为每个「模块 + 参数」固定一个缓存文件、每次成功覆盖写入，回退取到的始终是该参数组合最近一次成功结果，无需额外维护版本索引。

## 5. 测试与 fixture

- 单元测试位于 `src-tauri/src/opgg.rs` 的 `#[cfg(test)] mod tests`：
  - 内联 flight 文本测试行解析、`$row:path` 链式引用、`props`→下标 3、`$undefined`、`$L` 保留、谓词定位。
  - 内联合成数据测试各模块的归一化/缺省值/过滤/排序/站位换算/单件过滤等边界。
  - 读取 `src-tauri/tests/fixtures/*.txt` 真实响应测试 6 个模块的完整解析（条数、关键字段、展开对象、样式匹配、重复合成件、缓存合并等）以及 404 flight。
  - 缓存回退测试全部在临时目录执行（不触碰真实缓存目录）。
  - `live_all_six_commands_smoke`：真实联网依次调用 6 个命令（要求 `fromCache == false`）并验证未知 deckId 的“未找到”。
- fixture 文件：`comps.txt`（514KB）、`comp-detail.txt`（899KB）、`champions.txt`（673KB）、`champ-detail.txt`（786KB）、`augments.txt`（354KB）、`items.txt`（631KB）、`bad-comp.txt`/`bad-champ.txt`（约 190KB）。

## 6. 已知不确定项 / 备注

- `Comp.level` 的 `level` vs `strategyLevel` 取舍见 3.1；若前端希望展示搜牌等级，可改为优先 `strategyLevel`。
- `singleItems` 目前按 `itemNames.len() == 1` 过滤；若源 `recommendations` 未来混入多件组合，会被排除在 `singleItems` 之外（`builds` 完整保留所有组合）。
- 详情请求未携带 `version/runId`（实测可选）；若源站以后强制要求，可先从缓存/列表取得 `generation` 再拼接。
- 首次请求的 307 依赖 `reqwest` 默认重定向策略（上限 10 次）；`_rsc` 值由源站自动附加，无需手动生成。
- 直播测试打印的中文可能在某些 Windows 控制台代码页显示为乱码，但 JSON 字符串本身为正确 UTF-8。

## 7. v1.1 追加（2026-12-17）：unlock / 出装分类 / 装备统计

- **unlock**：源英雄对象 `unlock` 为中文条件数组（1–2 条，无需解锁则无该键）；`string_list_field` 归一化为 `string[]`（缺省 `[]`，元素 trim 后保留原文、跳过空白/非字符串；单个字符串按单元素数组，其他类型 `[]`）。`normalize_champion`、`normalize_list_unit`、`normalize_detail_unit`、`normalize_positioning` 均已透传；`normalize_positioning` 另透传 `unit.cost`（缺省 0）。fixture 实测：英雄列表 94 个中 32 个有 unlock；`comps` 的 `tables.champions` 87 个中 29 个；`comp-detail` 中莫德凯撒解锁条件为 `["9独特星级总数的【五杀乐队】。"]`，站位单位 `unit` 同带 `cost`/`unlock`。
- **出装分类**：`build_item_meta_map` 现存 `(name, imageUrl, category)`，`normalize_item_build` 的每个条目输出追加 `category`（缺失 `""`），`builds` 与 `singleItems` 共用。fixture 实测 `champ-detail` 全部装备元数据分类：core 39 / radiant 36 / artifact 32 / emblem 22 / misc 12 / support 4 / component 10 / synergy 20。
- **前端排序口径（2026-12-17 修订）**：op.gg 英雄详情 `detail.builds` 与 `detail.recommendations` 在服务端均按 `itemCount` 降序（热门排行）返回，且 `builds` 已过滤 ≥10 场；后端 `opgg_champion_detail` 归一化保留源顺序。前端英雄详情「出装排行」5 个标签（三件套 / 单件成装 / 神器 / 光明装备 / 纹章）按类别过滤后直接沿用源顺序，不再按 `avgPlacement` / `winRate` 二次重排。
- **`opgg_item_stats`**：`GET https://op.gg/zh-cn/tft/meta-trends/item?region={region}&tier={tier}`（默认 global / PLATINUM+，复用 RSC 抓取与重试）。数据对象谓词：`tab=="item"` + `context` 对象 + `metadata.items[]` + `items[]`（实测在行 `f` 的 `{"data":{...}}` 内）。`normalize_item_stats_data` 以 `data.items` 源顺序按 `key` 与 `metadata.items` 内连接，平铺 `name/imageUrl/category`；数值用 `number_field_or` 保留源整数/小数形态（缺失 0 / 0.0）；`champions` 仅过滤非对象并原样透传；`meta = {version, region, tier, season}`（`version/season` 缺失 null）。实测 fixture：`items` 145 条、分类 core 39 / radiant 36 / artifact 32 / emblem 22 / component 10 / support 4 / synergy 2（misc 无统计条目），首条 `DA_AdaptiveHelm`（totalCount 553112、avgPlacement 3.84、winRate 0.1852、top4Rate 0.6272，5 个适配英雄）。
- **缓存**：模块 `item-stats`，键 `item-stats:{region}:{tier}`，沿用 `fetch_with_cache`（成功写缓存 `fromCache:false`；失败回退 `fromCache:true` + 原 `cachedAt`；无缓存 `Err("抓取装备统计失败且无可用缓存: ...")`）。
- **测试**：新增 `item-stats.txt` fixture（536KB，2026-12-17 UTC 抓取）；单测覆盖 fixture 解析/分类计数/字段齐全、合成数据 join 与缺省、缓存按 region/tier 隔离、`unlock` 与 `positioning.cost/unlock` 透传、`builds`/`singleItems` 的 `category`；新增 `live_item_stats_smoke` 直播冒烟（要求 `fromCache == false`）。

## 8. v1.2 追加（2026-12-18）：阵容需求徽章 `requirementBadges` 与组内排行口径

- **字段来源**：op.gg 列表 `payload.value.comps[].requirementBadges[]`，每项 `{type, key, name, imageUrl, description}`。`type:"augment"` = 英雄强化（如瑟提「爆梗重拳」`DA_Sett19_HeroAugment`）；`type:"emblem"` = 必备纹章（如「海之歌纹章」`DA_Oceansong19_Emblem`、「迅击鼓手纹章」`DA_Swiftstriker19_Emblem`）。46 条 fixture 中 38 条无徽章（源为 `[]`），9 条非空：7 条 `augment` + 2 条 `emblem`；单个阵容当前最多 1 个徽章。
- **归一化**：`normalize_requirement_badges(Option<&Value>) -> Vec<Value>`：源为数组时逐项仅保留对象（非对象跳过、保持源顺序），白名单输出 `{type,key,name,imageUrl,description}`；字符串字段 trim 后保留原文，缺失/非字符串补 `""`；缺失/null/非数组 → `[]`。`build_comp` 输出新增 `"requirementBadges"`；列表仍按源顺序（不重排）、缓存键与缓存结构不变。
- **详情合并**：`initialDetail.data.comp` 源数据没有 `requirementBadges`（字段清单：`id/labDeckId/name/cost/teamCode/units/flexUnits/traits/stats/strategyLevel/level/isReroll/difficulty`）。`find_list_comp_entry` 抽取列表条目匹配逻辑（`id == comp.id` / `deckId`，或 `labDeckId`），`find_list_comp_tier_rank` 与新增 `find_list_comp_requirement_badges` 共用；`normalize_comp_from_detail` 增加 `requirement_badges_fallback`，详情 comp 自身带数组时优先自身，否则用列表同条目归一化结果，匹配不到 → `[]`。`comp-detail.txt`（编舞师 莫德凯撒/梅尔）对应列表条目无徽章，输出 `[]`。
- **前端**：`Comp.requirementBadges: RequirementBadge[]`；通用组件 `RequirementBadges`（`comp-card.css` 的 `.req-badges/.req-badge`）：`augment` → `SafeImg` 图标 + `英雄强化 · {name}`，`emblem` → 图标 + `必备：{name}`，`title = description || name`，无徽章/旧收藏快照缺字段不渲染占位。`CompCard` 名称/标签区与 `CompDetailHero` 头卡标签区共用该组件。
- **排行口径**：`integratedTier.rank` 为全局 1..46 名（S=1–4、A=5–15、B=16–25、C=26–34、D=35–46），源列表顺序是 score 排序而非 rank 排序；op.gg 页面按 rank 升序（#1,#2,#3…）展示。前端 `groupCompsByTier` 分组仍为 S→A→B→C→D→未分级，但组内按 rank 升序：有限正数优先，`rank<=0`/缺失/非有限数排最后并保持源顺序（源下标 tie-break 的稳定排序）。后端不重排、不改 comps 源顺序。
- **搜索**：`compMatchesQuery` 追加匹配 `requirementBadges[].name`（脏元素/非数组容错）。
- **测试**：`comps_normalization_expands_indexes_and_fills_defaults` 补徽章白名单/trim/缺失字段断言；新增 `requirement_badges_handle_missing_non_array_and_dirty_items`、`comp_detail_merges_requirement_badges_from_list_entry`（id / deckId / labDeckId 匹配、匹配不到→[]、自身优先）；fixture 断言 46 条均为数组、9 条非空（7 augment + 2 emblem）、瑟提「爆梗重拳」与「海之歌纹章」全字段；前端补 `RequirementBadges`/`CompCard`/`CompDetailHero`/列表/详情/排序/搜索单测。

## 9. v1.3 追加（2026-12-18）：羁绊简介与档位效果 `description` / `levels`

- **数据来源（T19 实测）**：列表 `payload.tables.traits[]`（86 条 / 43 个 key，同一 key 重复两次：前一半带内联 `styleLevels/levels`，后一半经 RSC 引用复用；深度还原后两份均有完整 `description/levels`）与详情 `initialDetail.data.comp.traits[]`（8 条，节点自身带 `description`，`levels` 为 RSC 引用，深还原后完整）。`tables.traits` 中 42/43 个 key 的 `description` 非空（唯一为空的是 `DA_RnB19`），26/43 个 key 的 `levels` 非空；详情 8 条中 7 条简介非空（`DA_RnB19` 为 `""`）、5 条 `levels` 非空（Arcanist / Choreographer / Juggernaut / Pentakill / RnB）、3 条 unique 的 `levels = []`（Garen / Nidalee / Rell）。
- **特例**：`DA_EDM19`（电子舞曲）`levels = []` 但 `description` 自带 `(2)【电子舞曲】…` 文案；`DA_RnB19`（R&B）`description = ""` 但带 2 档 `levels`（count 1/2）；unique 类（如 `DA_Garen19_UniqueTrait`）仅简介、`levels = []`；`DA_Pentakill19` 在 count=5 时按 `styleLevels` 命中 `silver`，当前档 `levels[].count = 5` 文案为 `(5)35% %i:scaleAD%%i:scaleAP%，3个敌人`（保留 `%i:` 占位符与换行，由前端清洗）。
- **归一化**：新增 `normalize_trait_levels(Option<&Value>) -> Vec<Value>`：缺失/null/非数组/空 → `[]`；仅保留数组内对象项、保持源顺序，输出白名单 `{count?, description}`；`count` 仅严格整数（`value_to_strict_i64`，小数/缺失/非数值不输出该字段、不四舍五入）；`description` 缺失/非字符串补 `""`，原文原样保留换行与 `%i:`；`style` 数字不透传。
- **列表**：`normalize_list_trait` 从 `tables.traits[trait]` 追加 `description: str_field(entry,"description")` 与 `levels: normalize_trait_levels(entry.get("levels"))`；原有 5 字段与 `style` 匹配逻辑不变。
- **详情与兜底**：`CompTables::trait_effects(key)` 按 key 扫描 `tables.traits`（同 key 多条目时简介取首个非空、档位取首个归一化后非空 levels；找不到 → `("", [])`）；`normalize_detail_trait` 增加 `tables: Option<&CompTables>` 参数，自身 `description` 非空则优先自身否则用表兜底，自身 `levels` 归一化后非空则优先自身否则用表兜底；`normalize_comp_from_detail` 传入 `tables`（`normalize_comp_detail` 已构造 `payload → CompTables`）。缓存键/缓存结构/列表源顺序不变；旧缓存与旧收藏快照缺字段由前端容错。
- **测试**：新增 `trait_levels_normalization_handles_missing_non_array_and_dirty_items`（缺失/null/非数组、非对象跳过、非整数 count 省略字段、desc 缺失补 ""）；新增 `comp_detail_trait_effects_prefer_own_and_fallback_to_tables`（逐字段自身优先/空串空数组回退/同 key 多条目/无兜底/仅简介）；扩展 `comps_normalization_expands_indexes_and_fills_defaults`（合成列表 trait 7 字段精确断言）、`comps_fixture_matches_contract_shape`（全 46 阵容 trait 7 字段+level 仅 count/description；法师 3 档、五杀 count=5/silver/5 档文案、盖伦 unique levels=[]、R&B desc="" 2 档、EDM desc 非空 levels=[]）、`comp_detail_fixture_normalizes_comp_and_positioning`（8 条按 key 校验，7 条简介非空 + 5 条 levels 非空，Arcanist 3 档/Pentakill 5 档/RnB 空简介 2 档/3 个 unique 空 levels）。
- **前端口径**：`TraitLevel { count, description }` 追加进 `Trait`（`description: string; levels: TraitLevel[]`）；`lib/traitEffect.ts`：`isTraitActive`（`style` 为已知且非空档位样式；空/未知/脏数据 → false）、`currentTraitLevel`（`levels` 中 `count <= trait.count` 的最大档）、`nextTraitLevel`（`count > trait.count` 的最小档）、`buildTraitGuideTip(trait, countText?)` 生成 `\n` 多行：基础行（名称 · 档位label · 数量，等价旧 tip；`showCount=false` 传 `''` 省略数量）→ 简介（`sanitizeGameText` 清洗）→ `当前档位（N）：…` → `下一档（N）：…`；未激活/旧快照缺字段/清洗后为空退化为基础行，`levels = []` 只显示简介；`countText`（对比页共同羁绊如 `4/6`）只覆盖基础行数量展示，档位仍按 `trait.count` 计算。`TraitChip` 改为 `data-tooltip={tip}`（不再输出 `title`，由 `GlobalTooltip` 接管；详情/列表卡/推荐/适配/对比/收藏详情/ChampionHero 共用生效，`ChampionHero` 的 TraitRef 无 count/描述退化为基础行）。
- **占位符**：`GAME_ICON_LABELS` 在旧 10 项外补 `scaledr →（伤害减免）`、`scaleda →（伤害增幅）`、`scalesv →（法术吸血）`、`scalecritmult →（暴击伤害）`、`scalemanaregen →（法力回复）`（共 15 项，大小写不敏感）；`gameText.test.ts` 同步 key 数量与清洗断言。
- **前端测试**：新增 `lib/traitEffect.test.ts`（激活判定、当前/下一档、脏数据、多行文案、占位符清洗、countText、空/旧数据退化）；`dataDisplay.test.tsx` TraitChip 断言改 `data-tooltip` + 多行/退化用例；`pages/comps/__tests__/detail.test.tsx` 新增详情羁绊 chip 的 `data-tooltip` 含当前档位/清洗后中文断言；测试 fixture 的 `makeTrait` 默认补 `description: ''`、`levels: []`。
- **文档**：`docs/api-contract.md` 文末追加「v1.3 追加变更」；旧条文未改。

## 10. v1.4 追加（2026-12-18）：装备详情 `opgg_item_detail` 与适配英雄数据源切换

- **数据来源（T18 实测）**：`GET https://op.gg/zh-cn/tft/meta-trends/item/{itemKey}?region={region}&tier={tier}`（`RSC: 1` 头同现有；源站可能 307 重定向并自动附加 `_rsc` 参数，`reqwest` 默认跟随即可）。`category` / `sort` / `order` / `window` 对数据无效，只需 `region` / `tier`；`tier` 生效（`DIAMOND+` / `PLATINUM+` / `ALL` 等，不传默认 `ALL`）；后端命令默认 `region=global`、`tier=PLATINUM+`（`DEFAULT_TIER`），装备详情页显式传筛选快照 tier，合成推荐页固定传 `ALL`。
- **响应结构**：RSC flight 行 `a2` 内 `{"detail": {...}}`，`detail` 字段 `{ status, data, item, stats, champions, championsStatus }`。实测 `detail.item` 是行引用 `$a2:...:detail:data:metadata:items:15`（按 key 指向 `metadata.items` 中的装备对象）、`detail.stats` 是行引用 `$a2:...:detail:data:items:15`（指向 `data.items` 的统计条目）；`detail.champions` 是内联对象数组（全量适配英雄，按 `totalCount` 降序；字段 `{key, characterId, totalCount, winCount, top4Count, avgPlacement, winRate, top4Rate}`，`key === characterId`）；`detail.data.context` 是行引用（`version` / `season` / `region` / `tier` 等）；`detail.data.metadata.champions[]`（94 条，含 `name` / `imageUrl` / `tileImageUrl` 等）与 `detail.data.metadata.items[]`（175 条）可 join。`detail.status` / `detail.championsStatus` 为 `"ready"`。
- **后端实现**：`has_item_detail` 谓词（`detail.data` 对象，`detail.item` / `stats` 为对象或行引用，`detail.champions` 为数组或行引用）；`extract_item_detail` 校验 `detail.status == "ready"`，仅 `deep_resolve` 所需子树 `detail.item / stats / champions`、`detail.data.context`、`detail.data.metadata.champions / items`（**不还原整棵 `detail.data`**，避免遍历 `data.items` 145 条等无关大表）；`normalize_item_detail_item` 输出 `{key,name,imageUrl,description,category,components,effects,statDescription}`，`components` 按 `item.compositions[]` 顺序 join `metadata.items`，保持重复项，找不到元数据的 key 仍保留为 `{key,name:"",imageUrl:""}`；`effects` 原样（对象/数组/缺失 null）；`normalize_item_detail` 输出 stats 六项（`number_field_or`，计数缺省 0、比率/名次缺省 0.0）、champions 全量（仅过滤非对象项，保持源顺序；`name/imageUrl` 按 `metadata.champions` join，缺失 `""`；数值缺省同上）、`meta = {version, region, tier, season}`（`version/season` 取自 `context`，缺失 null；region/tier 回显入参）、顶层 `itemKey` 回显 trim 后入参。
- **命令**：`opgg_item_detail(item_key, region?, tier?)`，`item_key.trim()` 为空 → `Err("InvalidArg: itemKey 不能为空")`；默认 `region=global`、`tier=PLATINUM+`（空/空白同未传）；`itemKey` 用 `reqwest::Url::path_segments_mut().push` 做单路径段编码，query `[("region", region), ("tier", tier)]`（`+` 编码为 `%2B`）。`lib.rs` 在 `opgg_item_stats` 后注册；`opgg_mcp::opgg_item_champions` 保留且测试不动（前端不再调用）。
- **未找到 / 非法 key**：`__invalid__` 返回 HTTP 200 flight 内含 `NEXT_HTTP_ERROR_FALLBACK;404`（`text/x-component`，约 195KB），`is_flight_not_found` 先判 → `Err("未找到该装备（itemKey=__invalid__）")`，不写缓存；无缓存直接透出（有同键缓存则按 `fetch_with_cache` 语义回退）。
- **缓存**：模块 `item-detail`，键 `item-detail:{itemKey}:{region}:{tier}`（仿 `champion-detail`）；`fetch_with_cache`（成功写缓存 `fromCache:false`；失败/解析失败（含 `status != "ready"`）回退同键缓存 `fromCache:true` + 原 `cachedAt`；无缓存普通失败 `抓取装备详情失败且无可用缓存: ...`，未找到类直接透出）。测试辅助 `load_item_detail_with_body` 注入响应 future 供离线单测覆盖 404/缓存回退/键隔离。
- **fixture 与断言**：`src-tauri/tests/fixtures/item-detail.txt`（665,729 字节，`DA_Artifact_GoldCollector` / `global` / `DIAMOND+`，2026-12-18 抓取）。`extract_item_detail` + `normalize_item_detail` 实测：`item = 金币收集者`（category `artifact`，description 保留 `%i:goldCoins%`，statDescription 含 `%i:scaleAD%`，components `[]`（神器无配方），effects 4 键）；`stats = 9407 / 1626 / 5686 / 3.95 / 0.1729 / 0.6044`；`champions` 71 条（全量源顺序 totalCount 非增；首条 `DA_Jhin19` 烬 1253/245/773/3.88/0.1955/0.6169；末条 `DA_DrMundo19` 蒙多医生；全部 name/imageUrl 非空）；`meta = {version:"19.1c", region:"global", tier:"DIAMOND+", season:19}`。T18 实测同 key champions 数量随 tier 变化：DIAMOND+ 71 / PLATINUM+ 92 / ALL 94；与旧 MCP `opgg_item_champions` 字段同构（多 key、全量、可按 tier/region），MCP 只是子集旧快照，可完全替代。
- **后端测试**：`item_detail_fixture_normalizes_item_stats_champions_and_meta`、`item_detail_normalization_joins_components_and_handles_defaults`、`item_detail_extraction_requires_ready_status_and_resolves_refs`、`item_detail_invalid_key_flight_404_returns_not_found_and_writes_no_cache`、`item_detail_cache_fallback_is_scoped_by_key_region_and_tier`、`commands_reject_empty_ids_without_network`（补 itemKey 空校验与 URL 编码）、`http_request_builder_encodes_tier_plus_and_sets_required_headers`（补 item URL/tier 编码）、`live_item_detail_smoke`（真实联网：GoldCollector DIAMOND+ 直连 `fromCache=false`、champions 非空且字段齐全；`__invalid__` 返回未找到 Err）。
- **前端**：`types/item.ts` 移除旧 `ItemChampions*`，新增 `ItemDetailComponentRef / ItemDetailItem / ItemDetailStats / ItemDetailChampion / ItemDetailMeta / ItemDetailResponse`；`api/opgg.ts` 移除 `itemChampions`，新增 `itemDetail(itemKey, { region?, tier? })`（空 key → `BAD_ARGS`）；`state/hooks/useItemDetail.ts` 新 `useItemDetail(key, params, toastPrefix?)`（key/region/tier 变化重拉、竞态丢弃、可选前缀 toast、reload）与 `useItemDetailMap(region, tier)`（首次展开懒加载、成功一次、retry 强制、多 key 独立），删除 `useItemMcp.ts`。
- **前端装备详情**：`ItemsPage` 向 `ItemDetailView` 透传 `filters.region / filters.tier`；`ItemDetailView` 用 `useItemDetail(detailKey, { region, tier }, '加载装备详情失败：')`，刷新 handle 改名为 `reload`；`ItemMcpSection` 重写为 `ItemChampionsSection`：标题「适配英雄排行（op.gg）」，来源行 `数据来源：op.gg 装备详情 · meta-trends/item/{itemKey}`，新增统计摘要（`StatsGrid` 4 格场次/吃鸡率/前四率/平均名次 + 版本/段位/区域/缓存时间，`tierLabel/regionLabel` 中文标签），适配英雄前 10 + 展开更多/收起，loading/error/empty/fromCache 提示沿用旧样式；`McpHeroRow` 优先用条目 `name/imageUrl`（缺失回退缓存英雄解析），费用色/解锁仍查缓存英雄。
- **前端合成推荐**：`RecommendPage` 用 `useItemDetailMap(data.filters.region, 'ALL')`，`CraftTab` / `CraftResultCard` 透传 `itemDetailMap`，`CraftMcpPanel` 重写为 `CraftChampionsPanel`（文案「适配英雄（op.gg）」「点击加载 op.gg 适配英雄（Top 5）」/「收起 op.gg 适配英雄」，来源行同上；默认收起、前 5 + 展开更多、失败重试、缓存提示沿用）。
- **前端测试**：新增/改写 `api/opgg.test.ts`（itemDetail）、`state/hooks/useItemDetail.test.tsx`、`lib/mcp.test.ts`（来源文案/缓存提示）、`components/__tests__/mcpHeroPickerCompare.test.tsx`（条目 name/imageUrl 优先）、`pages/items/__tests__/detailChampions.test.tsx`（统计摘要/全量展开/来源/缓存/错误重试/竞态/刷新）、`guideView`/`rankView`（改 mock `itemDetail`）、`pages/recommend/__tests__/craft.test.tsx`（tier=ALL、新文案/来源/缓存）、`tabs.test.tsx` / `champ.test.tsx` / `match.test.tsx`（mock 与 fixture 更新）、`shell/__tests__/App.test.tsx`（mock `itemDetail`）。
- **grep 确认**：`app/src` 中不再出现 `itemChampions` / `opgg_item_champions` / `useItemMcp` / `useItemChampions` / `MCP`（`McpHeroRow` 组件名与 `*-mcp-*` CSS 类名按任务允许保留，仅 UI 文案与数据源已清理）；`api/opgg.ts` 不再封装任何 MCP 命令。
- **文档**：`docs/api-contract.md` 文末追加「v1.4 追加变更」；README 同步适配英雄数据源说明、命令数与验证结果；旧条文未改。
