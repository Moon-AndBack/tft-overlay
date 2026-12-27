# TFT 助手 IPC 契约（v1，已冻结）

> 备注（2026-12-18）：当前前端位于 `app/`（Vite + React + TS strict），`frontendDist` 为 `../app/dist`。契约正文保留不改。
>
> 备注（2026-12-18）：自动化功能已按用户要求移除；数据层（`opgg_*` / `favorites_*` / `opgg_item_champions`）条文不受影响。

本文档是前端与 op.gg 数据模块（`src-tauri/src/opgg.rs`）之间的唯一接口约定。
命令名、JS 调用参数名、返回 JSON 字段名以本文档为准，并与以下三处保持逐字一致：

- `src-tauri/src/lib.rs` 的 `tauri::generate_handler![...]` 注册
- `src-tauri/src/opgg.rs` 的 `#[tauri::command]` stub
- `src-tauri/src/local.rs` 的收藏命令实现

> 当前状态：`opgg.rs` 仅有 stub，调用会返回 `Err("not implemented")`；`local.rs` 已完整实现。
> 下游可填充 `opgg.rs` 与重写前端，但**不要修改命令名、参数名或本文档定义的返回字段**。

---

## 1. 通用约定

### 1.1 调用方式

`tauri.conf.json` 已设置 `app.withGlobalTauri: true`，前端无需打包工具即可使用全局 `window.__TAURI__`：

```js
const { invoke } = window.__TAURI__.core;

try {
  const data = await invoke('opgg_comps', {
    region: 'global',
    tier: 'PLATINUM+',
    window: '72',
  });
  console.log(data.comps, data.meta, data.cache);
} catch (err) {
  // Rust 命令返回 Err(String) 时，invoke 的 Promise 被 reject，err 即错误字符串
  console.error(String(err));
}
```

- JS 端参数对象的 key 一律为 **camelCase**，与 Rust 参数名的映射如下：
  - `deckId` ↔ `deck_id`（`opgg_comp_detail`）
  - `championKey` ↔ `champion_key`（`opgg_champion_detail`）
  - 其余参数（`region`、`tier`、`window`、`comp`、`id`）单词一致。
- 可选参数可以省略、传 `null` 或传空字符串 `""`，均视为使用默认值。
- `opgg_*` 命令在 Rust 端是 `async fn`，收藏命令是同步 `fn`；对前端来说都是 `await invoke(...)`，没有区别。
- 所有返回值为 JSON 对象；字段名全部为 camelCase。所有列表字段无数据时返回 `[]`，不返回 `null`（明确标注可空的字段除外）。

### 1.2 类型与格式约定

| 约定 | 说明 |
| --- | --- |
| 时间字符串 | ISO 8601 UTC，形如 `2026-12-17T08:00:00.000Z`（`to_rfc3339_opts(SecondsFormat::Millis, true)` 或等价格式） |
| 比率字段 | `winRate`、`top2Rate`、`top4Rate`、`pickRate` 均为 **0..1 小数**（如 `0.1607` 表示 16.07%），与 op.gg 源数据一致，不是百分数 |
| 计数/名次/费用 | JSON number；可缺失的用 `number \| null` |
| 图片地址 | 绝对 `https://` URL；源数据缺失时为空字符串 `""`，前端需容错（`onerror` 隐藏或显示占位） |
| 缺失的可选信息 | 标注 `\| null` 的返回 `null`；未标注的字符串返回 `""`、数组返回 `[]`、数值返回 `0`（特殊说明除外） |
| 归一化 | 后端返回**已归一化**的结构：英雄/装备/羁绊/索引引用等都已展开为对象，前端不要再解析 op.gg 的索引表或 RSC 引用 |

### 1.3 通用 `cache` 字段

除收藏命令外，每个 `opgg_*` 命令成功时都带 `cache`：

```ts
interface CacheInfo {
  fromCache: boolean;      // true = 本次直连抓取/解析失败，回退到本地缓存
  cachedAt: string | null; // 缓存写入时间（ISO 8601 UTC）
}
```

- **直连成功**：`fromCache: false`。实现应始终把本次归一化数据写入缓存，并将 `cachedAt` 设为本次写入时间（非空）；仅当实现确实没有写缓存时 `cachedAt` 才为 `null`。
- **缓存回退**：直接抓取或解析失败，但本地存在该模块 + 查询参数可用的缓存时，**不报错**，返回缓存数据并置 `fromCache: true`，`cachedAt` 为该缓存条目当初写入的时间（回退时必非 `null`）。
- **失败**：直连失败且没有可用缓存时返回 `Err(String)`，前端进入 `catch` 提示错误。
- 前端的职责：`fromCache` 仅用于提示（例如“离线缓存 · 更新于 {cachedAt}”），不要把它当错误处理。

### 1.4 错误约定

- Rust 命令统一返回 `Result<Value, String>`；失败时为 `Err(String)`，内容是可直接展示给用户的中文或简短技术说明（不要返回整页 HTML）。
- 前端用 `try/catch` 捕获并提示；`cache.fromCache === true` 的缓存回退不会 reject。
- 当前 stub 阶段，`opgg_*` 命令会 reject，错误字符串为 `not implemented`。

### 1.5 默认参数

| 参数 | 默认值 | 适用命令 | 说明 |
| --- | --- | --- | --- |
| `region` | `"global"` | 所有带 `region` 的命令 | 原样传给 op.gg 的地区代码（小写） |
| `tier` | `"PLATINUM+"` | `opgg_comps`、`opgg_comp_detail`、`opgg_champion_detail` | op.gg 段位代码；拼接到 URL 查询串时必须把 `+` 编码为 `%2B`（`reqwest` 的 `.query()` / `URLSearchParams` 会自动处理） |
| `window` | `"72"` | `opgg_comps`、`opgg_comp_detail` | 时间窗口字符串，原样传给 op.gg |
| `version` | 最新补丁（不传） | `opgg_comps`、`opgg_comp_detail`、`opgg_read_cache` | 可选补丁筛选：传 `meta.patches[].version`（如 `set19-v54`）；不传 = 最新补丁 |
| `runId` | 最新补丁（不传） | `opgg_comps`、`opgg_comp_detail`、`opgg_read_cache` | 可选补丁筛选：传 `meta.patches[].runId`（如 `20261219T172346Z`），与 `version` 配对使用 |
| `deckId` | 必填 | `opgg_comp_detail` | 传 `opgg_comps` 返回的 `Comp.id` |
| `championKey` | 必填 | `opgg_champion_detail` | 传 `opgg_champions` 返回的 `Champion.key` |

`region`/`tier`/`window` 为空串或仅空白时按未传处理，使用默认值；非空值 trim 后原样下传，并由后端在 `meta` 中回显解析后的值。`version`/`runId` 为空串或仅空白时同样按未传处理（最新补丁）。

---

## 2. 命令总览

| 命令 | JS 调用参数 | 成功返回（顶层字段） | 实现位置 |
| --- | --- | --- | --- |
| `opgg_comps` | `{ region?, tier?, window?, version?, runId? }` | `{ comps, meta, cache }` | `opgg.rs` stub |
| `opgg_comp_detail` | `{ deckId, region?, tier?, window?, version?, runId? }` | `{ comp, positioning, meta, cache }` | `opgg.rs` stub |
| `opgg_champions` | `{ region? }` | `{ champions, meta, cache }` | `opgg.rs` stub |
| `opgg_champion_detail` | `{ championKey, region?, tier? }` | `{ champion, stats, builds, singleItems, meta, cache }` | `opgg.rs` stub |
| `opgg_augments` | 无 | `{ augments, meta, cache }` | `opgg.rs` stub |
| `opgg_items_guide` | 无 | `{ items, components, meta, cache }` | `opgg.rs` stub |
| `favorites_list` | 无 | `{ favorites }` | `local.rs` 已实现 |
| `favorites_save` | `{ comp }` | `{ favorites }` | `local.rs` 已实现 |
| `favorites_remove` | `{ id }` | `{ favorites }` | `local.rs` 已实现 |

调用示例汇总：

```js
await invoke('opgg_comps', { region: 'global', tier: 'PLATINUM+', window: '72' });
await invoke('opgg_comp_detail', { deckId: comp.id, region: 'global', tier: 'PLATINUM+', window: '72' });
// 可选：切换到历史补丁（version/runId 来自 meta.patches[]）
await invoke('opgg_comps', { region: 'global', tier: 'PLATINUM+', window: '72', version: 'set19-v54', runId: '20261219T172346Z' });
await invoke('opgg_champions', { region: 'global' });
await invoke('opgg_champion_detail', { championKey: champion.key, region: 'global', tier: 'PLATINUM+' });
await invoke('opgg_augments');
await invoke('opgg_items_guide');
await invoke('favorites_list');
await invoke('favorites_save', { comp });
await invoke('favorites_remove', { id: comp.id });
```

---

## 3. 数据结构与各命令返回

### 3.1 公共类型

```ts
interface ItemRef {
  key: string;      // 如 "DA_AdaptiveHelm" / "DA_Component_TearOfTheGoddess"
  name: string;     // 中文名，如 "适应性头盔"
  imageUrl: string; // 绝对 https URL，缺失时 ""
}

interface CacheInfo {
  fromCache: boolean;
  cachedAt: string | null;
}

interface SimpleMeta {
  patch: string | null;    // 源站补丁号（如 "19.2"）；无独立补丁字段时为 null（前端可回退显示 version）
  version: string | null;  // 数据版本：符文为 context.version；图鉴为 data.version（如 "19.2"）
  updatedAt: string | null; // 数据更新时间（ISO 8601）；源站未提供则为 null
}

interface ChampionMeta {
  patch: string | null;     // 源站补丁号，无则为 null
  version: string | null;   // op.gg context.version（如 "19.1c"）
  region: string;           // 实际使用的地区，默认 "global"
  updatedAt: string | null; // 数据更新时间（ISO 8601）；源站未提供则为 null
}
```

### 3.2 `opgg_comps` —— 阵容排行列表

**调用**：`invoke('opgg_comps', { region?, tier?, window?, version?, runId? })`（参数都可省略）
默认值：`region = "global"`、`tier = "PLATINUM+"`、`window = "72"`；`version`/`runId` 缺省 = 最新补丁。
传 `version`/`runId` 时后端会在 URL 追加 `version=<v>&runId=<r>` 并切换到对应补丁的数据与缓存。

**返回**：

```ts
interface CompsResponse {
  comps: Comp[];
  meta: CompsMeta;
  cache: CacheInfo;
}

interface CompsMeta {
  patch: string | null;           // generation.patch，如 "19.2"
  artifactVersion: string | null; // generation.artifactVersion，如 "set19-v48"
  runId: string | null;           // generation.runId，如 "20261216T201110Z"
  updatedAt: string | null;       // 快照生成时间（ISO 8601 UTC）；可由 generation.runId（YYYYMMDDTHHMMSSZ）转换，无法解析则 null
  region: string;                 // 解析后的 region
  tier: string;                   // 解析后的 tier
  window: string;                 // 解析后的 window
  gameCount: number | null;       // 样本对局总数；源数据缺失则 null
  newPatchAnalyzing: boolean;     // 新补丁是否仍在分析中；缺失按 false
  patches: PatchOption[];         // 可选补丁列表；源 metadata 缺失时 []（不省略字段）
}

interface PatchOption {
  patch: string | null;    // 补丁号，如 "19.2b"
  version: string | null;  // artifactVersion，如 "set19-v54"；请求时作为 version 参数
  runId: string | null;    // 数据快照 id，如 "20261219T172346Z"；请求时作为 runId 参数
  active: boolean;         // 是否为当前激活补丁（按 metadata.active 的 artifactVersion+runId，缺失时按 currentPatch）
}

interface Comp {
  id: string;                // 源 comp.id（如 "c346665542db057e4dda38b7cf2f5843"）；也是 opgg_comp_detail 的 deckId
  name: string;              // 阵容名，如 "编舞师 莫德凯撒/梅尔"
  tier: string;              // 源 integratedTier.tier，如 "S"
  rank: number;              // 源 integratedTier.rank，整数名次（1 为最前）
  stats: CompStats;
  cost: number;              // 阵容总费用，缺失按 0
  level: number | null;      // 推荐等级（源 strategyLevel / level，如 9）；缺失 null
  isReroll: boolean;         // 是否赌狗/重抽阵容，缺失按 false
  difficulty: number | null; // 难度（源为数字，如 1..5）；缺失 null
  teamCode: string;          // 源 teamCode，缺失 ""
  units: Unit[];             // 主力/成型单位（含装备）
  flexUnits: Unit[];         // 灵活位单位，结构同 units；无则 []
  traits: Trait[];           // 羁绊（已展开名称/图标/计数/样式）
}

interface CompStats {
  avgPlacement: number; // 平均名次
  winRate: number;      // 吃鸡率（0..1）
  top2Rate: number;     // 前二率（0..1）
  top4Rate: number;     // 前四率（0..1）
  pickRate: number;     // 选取率（0..1）
  count: number;        // 该阵容样本对局数
  score: number;        // op.gg 综合评分
  // ...op.gg 原始 stats 的其余字段原样透传（如 tier、pickRatePerLobby、smallSample）
  [key: string]: unknown;
}

interface Unit {
  key: string;           // 英雄 key，如 "DA_Garen19"（与 opgg_champions 的 key 同体系）
  name: string;          // 中文名
  imageUrl: string;      // 头像/原图 https URL，缺失 ""
  cost: number;          // 费用，缺失按 0
  items: ItemRef[];      // 推荐装备，已展开为对象；可为 []；可重复（如双同件）
  star: number;          // 目标星级，1/2/3；缺失按 1
  role: string;          // 源 role，如 "carry" / "tank" / "cap" / "other"，缺失 ""
  isCore: boolean;       // 是否核心单位，缺失按 false
  priority: number | null; // 源 priority，非核心单位通常为 null
}

interface Trait {
  key: string;      // 羁绊 key，如 "DA_Pentakill19"
  name: string;     // 中文名
  imageUrl: string; // 羁绊图标 https URL，缺失 ""
  count: number;    // 激活人数，缺失按 0
  style: string;    // 羁绊样式名，如 "bronze" / "silver" / "gold" / "prismatic" / "unique"；
                    // 由源 trait.styleLevels 按 count 匹配得到，不做数字样式透传；匹配不到为 ""
}
```

**归一化要点（opgg 下游）**：

- `Comp.tier` / `Comp.rank` 只来自 `integratedTier`，不要用 `stats.tier`（那是 op.gg 的另一个评级字段，留在 `stats` 透传里）。
- `units`、`flexUnits` 中源数据的 `champion`、`items` 等索引必须展开为对象；`traits` 中的 `trait` 索引同理，并补上 `styleLevels` 匹配出的 `style`。
- 缺失的必需数值字段按上表默认值补齐，保证前端拿到的字段始终存在且类型一致。
- `comps` 顺序遵循源站排行顺序；前端如需其他排序可自行处理。
- 每条 `Comp` 必须能原样传给 `favorites_save`（收藏就是保存整份 `Comp` 快照）。

### 3.3 `opgg_comp_detail` —— 阵容详情与站位

**调用**：`invoke('opgg_comp_detail', { deckId, region?, tier?, window?, version?, runId? })`

- `deckId`：必填非空字符串，传 `opgg_comps` 返回的 `Comp.id`（空串返回 `Err`）。
- 默认值：`region = "global"`、`tier = "PLATINUM+"`、`window = "72"`；`version`/`runId` 缺省 = 最新补丁。
- `version`/`runId` 应与列表请求保持一致，才能命中同一补丁的详情缓存。

**返回**：

```ts
interface CompDetailResponse {
  comp: Comp;               // 结构同 3.2 的 Comp（同一套归一化规则）
  positioning: Positioning;
  meta: CompsMeta;          // 结构同 3.2 的 CompsMeta（回显解析后的 region/tier/window）
  cache: CacheInfo;
  // v1.5 追加（均可选；缺失时后端默认空值，前端需容错）
  variants?: CompVariant[];                 // 缺省 []
  situationalUnits?: CompSituationalUnit[]; // 缺省 []
  coreComponents?: CompCoreComponent[];     // 缺省 []
  artifacts?: CompArtifact[];               // 缺省 []
  timeline?: CompTimeline;                  // 缺省 { available: false, levels: [] }
  itemPriority?: CompItemPriority[];        // 缺省 []
  emblems?: CompEmblem[];                   // 缺省 []
  recommendedAugments?: CompRecommendedAugments; // 缺省 { silver: [], gold: [], prismatic: [] }
}

interface Positioning {
  available: boolean;        // 是否有可用站位样本；false 时 units 必为 []
  columns: 7;                // 固定 7 列
  rows: 4;                   // 固定 4 行
  units: PositioningUnit[];
}

interface PositioningUnit {
  championKey: string;   // 英雄 key（同 Unit.key）
  name: string;          // 中文名
  cell: number;          // 棋盘格编号，整数 0..27，行优先：row = Math.floor(cell / 7)（0..3，自上而下），col = cell % 7（0..6，自左向右）
  concentration: number; // 站位集中度，0..1 小数（源 concentration）
  sampleN: number;       // 该格站位样本数（源 sampleN）
}
```

v1.5 扩展字段类型（均为可选字段/缺省为空，复用既有 `ItemRef` / `Unit`）：

```ts
interface CompVariant {
  id: string;
  sourceKind: string;
  teamCode?: string;
  units: Unit[];            // 复用详情 unit 结构
  share?: number;
  count?: number;
  avgPlacement?: number;
  role?: string;
  label?: string;
  level?: number;
  addedUnits?: Unit[];
  removedUnits?: Unit[];
  stage?: string;
}

interface CompSituationalUnit {
  unit: Unit;
  share?: number;
  count?: number;
  avgPlacement?: number;
}

interface CompCoreComponent {
  item: ItemRef;
  copies: number;
}

interface CompArtifact {
  item: ItemRef;
  unit?: Unit;
  holdRate?: number;
  count?: number;
  avgPlacement?: number;
  necessity?: number;
  delta?: number;
  deckCount?: number;
}

interface CompTimeline {
  available: boolean;
  reason?: string;
  count?: number;
  levels: Array<{
    level: number;
    stage?: string;
    count?: number;
    averageRolls?: number;
    roundWinRate?: number;
    units: Array<{ unit: Unit; appearanceRate?: number }>;
  }>;
}

interface CompItemPriority {
  unit: Unit;
  priority?: number | null;
  dependency?: unknown;
  count?: number;
  core?: CompItemPick[];
  important?: CompItemPick[];
  optional?: CompItemPick[];
  artifact?: CompItemPick[];
  radiant?: CompItemPick[];
}

interface CompItemPick {    // item pick 各字段均可选
  item?: ItemRef;
  itemCategory?: string;
  delta?: number;
  deltaText?: string;
  holdRate?: number;
  count?: number;
  avgPlacement?: number;
  estimate?: number;
  holdText?: string;
  scoreKind?: string;
  scoreValue?: number;
}

interface CompEmblem {
  items: ItemRef[];
  share?: number;
  count?: number;
  avgPlacement?: number;
  delta?: number;
  wearerStats?: unknown;
}

interface CompRecommendedAugments {
  silver: unknown[];   // best-effort，可能为空
  gold: unknown[];
  prismatic: unknown[];
}
```

**归一化要点**：

- `positioning.units` 只输出有合法整数 `cell` 的样本；`cell` 必须落在 `0..27`，按行优先编号。若源数据的格子编号体系不同，由后端转换为该编号后再返回。
- 没有站位数据或没有合法样本时返回 `positioning: { available: false, columns: 7, rows: 4, units: [] }`，**不要因此报错**。
- 未知/不存在的 `deckId` 若源站没有有效详情，返回 `Err(String)`（例如“未找到该阵容”）。
- `units` 顺序不作强制约定（建议按源 `displayOrder` 或 `concentration` 降序）；前端按 `championKey` 匹配即可。

### 3.4 `opgg_champions` —— 英雄排行列表

**调用**：`invoke('opgg_champions', { region? })`；默认 `region = "global"`。该命令没有 `tier`/`window` 参数。

**返回**：

```ts
interface ChampionsResponse {
  champions: Champion[];
  meta: ChampionMeta; // 3.1：{ patch, version, region, updatedAt }
  cache: CacheInfo;
}

interface Champion {
  key: string;               // 英雄 key，如 "DA_19_Ahri"；详情命令的 championKey 用它
  name: string;              // 中文名
  cost: number;              // 费用，缺失按 0
  imageUrl: string;          // 头像/棋子图 https URL（优先 tile 图），缺失 ""
  traits: TraitRef[];        // 羁绊引用，至少含 name；源有 key/imageUrl 时应带上
  stats: ChampionStats;      // 对局表现统计（见下），无数据时各数值为 0
  ability: Ability;          // 技能信息
  role: string;              // 源 role，如 "APCaster"；缺失 ""
}

interface TraitRef {
  key?: string;     // 有则带上，没有则省略该字段（不要输出 null）
  name: string;
  imageUrl?: string; // 有则带上，没有则省略该字段（不要输出 null）
}

interface Ability {
  name: string;        // 技能名，缺失 ""
  description: string; // 技能描述（保留源文本），缺失 ""
  imageUrl: string;    // 技能图标 https URL，缺失 ""
}

interface ChampionStats {
  totalCount: number;   // 样本对局数
  winCount: number;     // 第一名场次
  top4Count: number;    // 前四场次
  avgPlacement: number; // 平均名次
  winRate: number;      // 吃鸡率（0..1）
  top4Rate: number;     // 前四率（0..1）
}
```

**归一化要点**：

- `Champion.stats` 是**对局表现统计**（`ChampionStats`，来自源数据 `data.champions` 按 key 合并），不是英雄基础战斗属性（血量/攻击力等）；基础属性不进入本契约。
- 若某英雄没有表现数据，仍需返回该英雄，`stats` 六项全部为 `0`。
- `champions` 顺序遵循源站顺序；前端可按 `stats` 自行排序。
- `meta.version` 取 `context.version`（如 `19.1c`）。

### 3.5 `opgg_champion_detail` —— 英雄详情

**调用**：`invoke('opgg_champion_detail', { championKey, region?, tier? })`

- `championKey`：必填非空字符串（`Champion.key`；空串返回 `Err`）。
- 默认值：`region = "global"`、`tier = "PLATINUM+"`（段位影响 `stats`、`builds`、`singleItems` 的统计口径）。

**返回**：

```ts
interface ChampionDetailResponse {
  champion: Champion;            // 结构同 3.4 的 Champion；stats 与顶层 stats 相同
  stats: ChampionStats;          // 结构同 3.4 的 ChampionStats
  builds: ItemBuild[];           // 多件装备组合排行
  singleItems: ItemBuild[];      // 单件装备排行（items 只有 1 个元素）
  meta: ChampionMeta;            // 3.1
  cache: CacheInfo;
}

interface ItemBuild {
  items: ItemRef[];              // 已展开的装备对象；builds 通常 2~3 件，singleItems 为 1 件；可重复
  itemCount: number;             // 源字段 itemCount：该出装组合的样本对局数（不是 items.length！）缺失按 0
  totalChampionCount: number;    // 该英雄总样本数
  totalCount: number;            // 组合样本数（通常与 itemCount 相同）
  winCount: number;              // 第一名场次
  top4Count: number;             // 前四场次
  avgPlacement: number;          // 平均名次
  winRate: number;               // 吃鸡率（0..1）
  top4Rate: number;              // 前四率（0..1）
}
```

**归一化要点**：

- `builds[].items` / `singleItems[].items` 由源数据的装备 key 列表解析为 `ItemRef`（名称、图标来自装备元数据）；解析不到的 key 跳过。
- `builds`、`singleItems` 保持源排行顺序；无数据时返回 `[]`。
- 未知 `championKey` 返回 `Err(String)`。

### 3.6 `opgg_augments` —— 强化符文梯度

**调用**：`invoke('opgg_augments')`（无参数，不需要传 `region`）。`meta` 为 `SimpleMeta`，其中 `version` 取 `context.version`。

**返回**：

```ts
interface AugmentsResponse {
  augments: Augment[];
  meta: SimpleMeta; // { patch, version, updatedAt }
  cache: CacheInfo;
}

interface Augment {
  key: string;
  name: string;
  description: string; // 保留源文本
  imageUrl: string;    // https URL，缺失 ""
  rarity: string;      // 源 metadata tier，通常为 "silver" / "gold" / "prismatic"；缺失 ""
  opTier: 'OP' | 'S' | 'A' | 'B' | 'C';
}
```

**归一化要点**：

- 以 `metadata.augments`（key/name/description/imageUrl/tier）按 key 合并排行数据 `augments`（key/opTier/sourceVersion）。
- 只输出能取得合法 `opTier`（`OP`/`S`/`A`/`B`/`C` 之一）的符文；其他值或缺失的条目不返回（不输出 `null`/未知档位）。
- 排序：按 `opTier` 强度 `OP > S > A > B > C`，同档保持源顺序。

### 3.7 `opgg_items_guide` —— 装备图鉴

**调用**：`invoke('opgg_items_guide')`（无参数）。`meta` 为 `SimpleMeta`，`version` 取图鉴数据的 `data.version`（如 `19.2`）。

**返回**：

```ts
interface ItemsGuideResponse {
  items: Item[];       // 全部装备（含基础件）
  components: Item[];  // 基础装备子集：items 中 category === "component" 的项，结构完全相同
  meta: SimpleMeta;    // { patch, version, updatedAt }
  cache: CacheInfo;
}

interface Item {
  key: string;
  name: string;
  imageUrl: string;          // https URL，缺失 ""
  description: string;       // 保留源文本
  category: string;          // 源 category，如 "component" / "core" / "radiant" / "artifact" / "emblem" / "support" / "synergy" / "misc"
  components: ItemRef[];     // 合成所需基础件，已解析为对象；空数组 = 不可合成或本身是基础件
  isUncraftable: boolean;    // 源 isUncraftable，缺失按 false
}
```

**归一化要点**：

- `item.components` 由源 `compositions` 的 key 数组按顺序解析为 `ItemRef[]`（从装备元数据取 name/imageUrl）：
  - **保留重复项**（例如需要两把暴风大剑的装备，`components` 中应出现两个相同的 `{key:"DA_Component_BFSword", ...}`）。
  - 无法解析的 key 跳过；`compositions` 为空或缺失时返回 `[]`。
- `items` 包含源数据全部装备（含 `category === "component"` 的基础件），顺序保持源顺序；`components` 是按 `category === "component"` 过滤出的同一批对象。
- `isUncraftable` 为 `true` 的装备通常 `components: []`。

---

## 4. 收藏（favorites）

已在 `src-tauri/src/local.rs` 完整实现，零额外依赖（`std::fs` + `serde_json` + `chrono`）。

### 4.1 命令

```ts
interface FavoritesResponse {
  favorites: FavoriteEntry[];
}

interface FavoriteEntry {
  comp: Comp;        // 保存时传入的完整 comp 快照（原样保存，不校验 Comp 内部结构）
  savedAt: string;   // 本次保存/更新时间的 ISO 8601 UTC 字符串，如 "2026-12-17T08:00:00.000Z"
}
```

| 命令 | JS 调用 | 行为 |
| --- | --- | --- |
| `favorites_list` | `invoke('favorites_list')` | 读取全部收藏；文件不存在/损坏返回 `{ favorites: [] }`，不报错 |
| `favorites_save` | `invoke('favorites_save', { comp })` | 按 `comp.id` upsert：已存在则覆盖快照并更新 `savedAt`，并移到列表最前；不存在则插入最前。返回最新全量 `{ favorites }` |
| `favorites_remove` | `invoke('favorites_remove', { id })` | 删除 `comp.id === id` 的条目并返回最新全量；`id` 不存在时无操作、不报错；`id` 为空串同样无操作 |

补充规则：

- **排序**：`favorites` 始终按 `savedAt` 从新到旧排列（最新保存或更新的在最前），后端负责维护顺序。
- **校验**：`comp` 必须是 JSON 对象且包含非空字符串 `comp.id`，否则 `Err("comp.id 必须是非空字符串")`，不改动文件；其余字段原样保存。
- 三个命令都不含 `cache` 字段。
- 示例：

```js
const { invoke } = window.__TAURI__.core;

const { favorites } = await invoke('favorites_list');
const saved = await invoke('favorites_save', { comp });
const afterRemove = await invoke('favorites_remove', { id: comp.id });
```

### 4.2 存储路径

按以下优先级解析（取不到或为空字符串则继续回退）：

1. `%LOCALAPPDATA%\tft-overlay\favorites.json`（正常情况）
2. `%APPDATA%\tft-overlay\favorites.json`
3. `<当前工作目录>\tft-overlay\favorites.json`（前两者都不可用时；当前目录也拿不到则退回相对路径 `tft-overlay\favorites.json`）

### 4.3 文件格式（UTF-8，无 BOM，格式化 JSON）

```json
{
  "favorites": [
    {
      "comp": {
        "id": "c346665542db057e4dda38b7cf2f5843",
        "name": "编舞师 莫德凯撒/梅尔"
      },
      "savedAt": "2026-12-17T08:00:00.000Z"
    }
  ]
}
```

- 落盘结构与命令返回的 `{ favorites }` 完全一致（`savedAt` 为 camelCase），中文直接以 UTF-8 写入、不转义为 `\uXXXX`。
- 原子写入：先写同目录 `favorites.json.tmp` 并 `sync_all`，再 `rename` 覆盖 `favorites.json`；失败会清理 `.tmp` 并返回 `Err`。读取时忽略 `.tmp`。
- 读取容错：文件不存在、空文件、非 UTF-8、非法 JSON、结构不符、缺少有效 `comp.id` 的条目均不报错——整体损坏按空列表处理，无有效 id 的条目被跳过。
- 进程内用全局 `Mutex` 串行化收藏的读改写，避免并发 `invoke` 丢失更新或争用 `.tmp`。
- 损坏文件在下次 `favorites_save` 时会被正常的新内容覆盖；`favorites_remove` 对不存在的 id 不写文件。

---

## 5. 窗口控制与权限

### 5.1 窗口配置（`src-tauri/tauri.conf.json`）

- 唯一窗口：`label: "main"`，`title: "TFT 助手"`，初始 `460 × 760`（最小 `460 × 560`），`resizable: true`、`decorations: false`（无边框）、`alwaysOnTop: true`、`center: true`。
- `app.withGlobalTauri: true`，`app.security.csp: null`（允许加载 op.gg 的 https 图片与内联样式/脚本；前端只加载本地受信内容）。
- `build.frontendDist: "../dist"`（相对 `src-tauri/`，指向仓库根 `dist/`），无 `devUrl`。

### 5.2 前端调用方式

```js
const { getCurrentWindow } = window.__TAURI__.window;
const appWindow = getCurrentWindow();

await appWindow.startDragging();      // 开始拖动窗口（通常由自定义标题栏 mousedown 触发）
await appWindow.minimize();           // 最小化
await appWindow.close();              // 关闭窗口
await appWindow.setAlwaysOnTop(true); // 设置置顶（boolean）
const onTop = await appWindow.isAlwaysOnTop(); // 读取当前是否置顶（boolean）
await appWindow.setFocus();           // 聚焦窗口
```

| 方法 | 需要的权限 |
| --- | --- |
| `startDragging()` | `core:window:allow-start-dragging` |
| `minimize()` | `core:window:allow-minimize` |
| `close()` | `core:window:allow-close` |
| `setAlwaysOnTop(bool)` | `core:window:allow-set-always-on-top` |
| `isAlwaysOnTop()` | `core:window:allow-is-always-on-top` |
| `setFocus()` | `core:window:allow-set-focus` |

以上权限已全部写入 `src-tauri/capabilities/default.json`，同时启用了 `core:default`，且 `windows: ["main"]` 仅绑定到 main 窗口。若下游新增其他窗口控制（如 `unminimize`、`setSize`），需在 capabilities 中补对应 `core:window:allow-*` 权限。

### 5.3 无边框窗口拖拽区域

- 元素加上 `data-tauri-drag-region` 属性后，Tauri 会在该元素上处理左键按下并调用 `startDragging()`（依赖 `core:window:allow-start-dragging`）。
- **属性不会继承**：父元素有 `data-tauri-drag-region` 时，内部需要参与拖拽的子元素（如标题文字、图标容器）也要各自加上该属性；按钮等交互控件**不要**加，确保可点击。
- 典型自定义标题栏：

```html
<header class="titlebar" data-tauri-drag-region>
  <span data-tauri-drag-region>TFT 助手</span>
  <div class="titlebar-actions">
    <button type="button" id="btn-pin" title="切换置顶">置顶</button>
    <button type="button" id="btn-min" title="最小化">—</button>
    <button type="button" id="btn-close" title="关闭">×</button>
  </div>
</header>
```

```js
document.getElementById('btn-pin').addEventListener('click', async () => {
  const appWindow = window.__TAURI__.window.getCurrentWindow();
  const next = !(await appWindow.isAlwaysOnTop());
  await appWindow.setAlwaysOnTop(next);
});
document.getElementById('btn-min').addEventListener('click', () => {
  window.__TAURI__.window.getCurrentWindow().minimize();
});
document.getElementById('btn-close').addEventListener('click', () => {
  window.__TAURI__.window.getCurrentWindow().close();
});
```

- 由于 `decorations: false`，没有系统标题栏，前端必须自行提供拖拽区以及最小化/关闭（及置顶切换）按钮。
- 需要拖动整窗时也可以不用 `data-tauri-drag-region`，在自定义 `mousedown` 处理器里直接调用 `appWindow.startDragging()`（需确保只响应鼠标左键且不拦截输入框/按钮）。

---

## 6. 数据来源与 opgg 下游实现参考

> 本节供实现 `opgg.rs` 的下游任务使用；初始化任务**没有**实现任何抓取/解析/缓存逻辑。

### 6.1 请求要点

- 站点：op.gg 中文站，基础前缀 `https://op.gg/zh-cn/tft/`（无 Cloudflare 拦截，可纯 HTTP 访问）。
- 必需请求头（缺 `RSC: 1` 会拿到完整 HTML 而不是 flight 数据）：

```http
User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36
Accept-Language: zh-CN,zh;q=0.9
RSC: 1
```

- 也可以带 `Accept: text/x-component`；响应 `Content-Type` 为 `text/x-component`。
- 所有查询参数用 `reqwest` 的 `.query(&[...])` 编码；特别注意 `tier=PLATINUM+` 的 `+` 必须编码为 `%2B`（原始 `+` 在 query 中会被解析成空格）。

### 6.2 核心路由

| 模块 | 方法与路径 | 查询参数 | 实测备注 |
| --- | --- | --- | --- |
| 阵容列表 | `GET https://op.gg/zh-cn/tft/meta-trends/comps` | `region=global&tier=PLATINUM%2B&window=72`；历史补丁再追加 `version=set19-v54&runId=20261219T172346Z` | payload 含 `generation{artifactVersion,runId,set,patch}`、`champions`/`traits`/`items` 元数据表、`comps[]`；`stats` 为 0..1 比率；`integratedTier{tier,rank}`；`gameCount`、`newPatchAnalyzing`；`metadata.currentPatch/active/archives` 提供补丁筛选选项 |
| 阵容详情 | `GET https://op.gg/zh-cn/tft/meta-trends/comps` | 在列表参数基础上加 `deckId=<Comp.id>`（含可选的 `version`/`runId`） | 实测 `deckId=<comp.id>` 与 `deckId=<labDeckId>` 均可返回详情；契约统一使用 `Comp.id`；多出站位样本（`cell`、`concentration`、`sampleN`） |
| 英雄列表 | `GET https://op.gg/zh-cn/tft/meta-trends/champion` | `region=global` | `context.version`（如 `19.1c`）；`metadata.champions[]`（key/name/cost/imageUrl/tileImageUrl/role/traits/ability）；`data.champions[]` 含 `totalCount/winCount/top4Count/avgPlacement/winRate/top4Rate` |
| 英雄详情 | `GET https://op.gg/zh-cn/tft/meta-trends/champion/{key}` | `region=global&tier=PLATINUM%2B` | `{key}` 用英雄 key（如 `DA_19_Ahri`，做路径编码）；含 `championStats`、装备组合排行等；源字段 `itemCount` 是组合样本对局数，不是装备件数 |
| 强化符文 | `GET https://op.gg/zh-cn/tft/meta-trends/augments` | 无 | `metadata.augments[]`（key/name/description/imageUrl/tier）+ `augments[]`（key/opTier）；`opTier` 观测值 `OP/S/A/B/C` |
| 装备图鉴 | `GET https://op.gg/zh-cn/tft/game-guide/items` | 无 | `data.version`（如 `19.2`，与英雄页 `context.version` 可能不同）；`metadata.items[]`（key/name/imageUrl/description/category/compositions[]/isUncraftable）；`compositions` 是基础装备 key 数组 |

### 6.3 RSC flight 响应解析提示

- 响应体是 `text/x-component` 的 RSC flight 文本，不是纯 JSON；按行分隔，每条形如 `<前缀>:<payload>`，例如：

```text
1:"$Sreact.fragment"
2:I[406649,["$2"],"default"]
...
0:{"generation":{"artifactVersion":"set19-v48",...},"comps":[...]}
```

- 行首可能是十六进制块 id（或为空），payload 可能是 JSON 字面量、带 RSC 引用的类 JSON（`$...`、`I[...]`、`["$","meta",...]`）、或普通文本。需要定位包含目标数据的行，截取 JSON 片段并解析/解析引用后才能得到完整结构。
- 抓取模块只负责产出第 3 节定义的归一化对象；不要把这些引用或索引泄漏给前端。

### 6.4 版本字段与缓存键

缓存键规则：**模块名 + 版本字段 + 查询参数（补齐默认值后归一化）**，详情类再加实体 id。

| 模块 | 版本字段（来源） | 缓存键示例（`:` 分隔） |
| --- | --- | --- |
| 阵容列表 `opgg_comps` | 查询参数 `version` / `runId`（可选补丁筛选；缺省用 `-` 占位） | `comps:global:PLATINUM+:72:-:-`（最新补丁）、`comps:global:PLATINUM+:72:set19-v54:20261219T172346Z`（历史补丁） |
| 阵容详情 `opgg_comp_detail` | 同上 + `deckId` | `comp-detail:global:PLATINUM+:72:c3466...:-:-` |
| 英雄列表 `opgg_champions` | `context.version` | `champions:19.1c:global` |
| 英雄详情 `opgg_champion_detail` | `context.version` + key + tier | `champion-detail:19.1c:DA_19_Ahri:global:PLATINUM+` |
| 强化符文 `opgg_augments` | `context.version` | `augments:19.1c` |
| 装备图鉴 `opgg_items_guide` | `data.version` | `items-guide:19.2` |

- 缓存位置由 `opgg.rs` 自行决定（建议 `%LOCALAPPDATA%\tft-overlay\cache\` 下，不要与 `favorites.json` 冲突）。
- 关键：回退发生时网络不可用，无法得知“当前版本”。实现需要额外维护“查询参数 → 最近一次成功缓存条目”的索引，或扫描同模块同查询参数的最近条目，才能正确实现 `cache.fromCache = true` 的降级。回退时 `cachedAt` 必须是该缓存条目**最初写入**的时间，不是本次回退的时间。
- 缓存中应保存已归一化的结果数据（可再附版本、写入时间、查询参数），这样离线回退时无需重新解析；前端收到的结构在直连与回退时完全一致，仅 `cache` 字段不同。

### 6.5 推荐处理流程

```text
1. 解析参数并补默认值（region=global, tier=PLATINUM+, window=72）
2. 尝试 HTTP 抓取（必需请求头）→ 解析 RSC → 校验数据 → 归一化为契约结构
3. 成功：写入缓存（记录 cachedAt=当前 UTC 时间），返回数据 + { fromCache: false, cachedAt }
4. 失败（网络错误、非 2xx、解析失败、结构缺失）：
   a. 查找同模块 + 同查询参数（+ 同实体 id）的最近可用缓存
   b. 找到：返回缓存数据 + { fromCache: true, cachedAt: 原缓存写入时间 }
   c. 找不到：Err(String)（如 "op.gg 请求失败且无可用缓存: <简短原因>"）
```

---

## 7. 文件与配置对照

| 文件 | 作用 |
| --- | --- |
| `src-tauri/Cargo.toml` | 包名 `tft-overlay`，lib `tft_overlay_lib`；预置 `tauri`、`tauri-build`、`serde`、`serde_json`、`reqwest`（rustls-tls + json）、`tokio`、`chrono`（serde） |
| `src-tauri/tauri.conf.json` | 无边框置顶悬浮窗、`frontendDist: "../dist"`、`withGlobalTauri: true`、`csp: null`、图标列表 |
| `src-tauri/capabilities/default.json` | main 窗口的窗口控制权限 |
| `src-tauri/src/lib.rs` | 注册全部 9 个命令 |
| `src-tauri/src/opgg.rs` | 6 个 `opgg_*` stub（由下游实现） |
| `src-tauri/src/local.rs` | 收藏持久化实现 + 单元测试 |
| `docs/api-contract.md` | 本契约 |

---

## 8. 变更规则

- 本契约为 v1，已冻结。下游实现 `opgg.rs` 时**只填充函数体与新增内部模块/辅助函数**，不改命令名和参数名。
- 若确需新增字段：只能**向后兼容地新增**（前端忽略未知字段）；删除/重命名/改类型必须同步修改 `opgg.rs`、`lib.rs`、`docs/api-contract.md` 并通知前端任务。
- 如发现实现与契约冲突，先以本文档为准修正实现；确实需要调整契约时，三处必须同步更新并在此节记录变更。

---

## 自动化模块（已移除）

自动化功能已于 2026-12-18 移除；本文档 v1 条文保持不变。

---

## op.gg MCP 补充命令：`opgg_item_champions`（v1 冻结后新增）

> 本节为 v1 数据契约冻结后新增的 op.gg MCP 补充命令，不改变上文 v1 命令与字段，旧条文保持原样。实现位于 `src-tauri/src/opgg_mcp.rs`，已在 `src-tauri/src/lib.rs` 的 `generate_handler!` 注册。

**调用**：`invoke('opgg_item_champions', { itemKey })`

- `itemKey`：必填非空字符串（trim 后为空 → `Err("InvalidArg: itemKey 不能为空")`）；传装备图鉴的 `Item.key`（如 `DA_InfinityEdge`）。该命令没有 `region` / `tier` / `window` 参数。
- JavaScript 封装：`TFT.api.itemChampions(itemKey)`（空 key 在前端直接 reject，`code: 'BAD_ARGS'`）。

**返回**：

```ts
interface ItemChampionsResponse {
  itemKey: string;               // 回显 trim 后的 itemKey
  champions: ItemChampion[];
  meta: {
    source: "opgg-mcp";          // 固定值
    fetchedAt: string;           // 本次成功抓取并归一化的时间（ISO 8601 UTC）；缓存回退时为原 payload 中的 fetchedAt
  };
  cache: {
    fromCache: boolean;          // 同 1.3 通用 cache 字段
    cachedAt: string | null;
  };
}

interface ItemChampion {
  characterId: string;           // 英雄 key（如 "DA_Jhin19"），同英雄列表 Champion.key 体系
  totalCount: number;            // 样本对局数（整数）
  winCount: number;              // 第一名场次（整数）
  top4Count: number;             // 前四场次（整数）
  winRate: number;               // 吃鸡率（0..1 小数）
  top4Rate: number;              // 前四率（0..1 小数）
  avgPlacement: number;          // 平均名次
}
```

**归一化要点**：

- 源数据为 MCP 工具返回的数组；顶层不是数组视为解析失败（可触发缓存回退）。
- 非对象条目、`characterId` 缺失/非字符串/空白 → 跳过；数值字段缺失或类型不符 → 整数按 `0`、浮点按 `0.0` 补齐（整数计数四舍五入，浮点过滤非有限值）；输出字段固定为上述 7 个，顺序保持源顺序（实测源数据已按 `totalCount` 降序）。
- `champions: []` 表示“无该装备的适配英雄数据”，是成功响应而非错误（例如不存在/非法 `itemKey` 时 MCP 返回 HTTP 200 + 空数组）；照常写缓存并返回 `fromCache: false`。
- 抓取失败后等待 600ms 重试 1 次；仍失败才进入缓存回退。

**缓存**：

- 正常路径：`%LOCALAPPDATA%\tft-overlay\cache\item-champions_<fnv1a64>.json`；目录解析依次回退 `LOCALAPPDATA` → `APPDATA` → 当前工作目录（不可用时落在当前目录的 `tft-overlay\cache\`，与 §4.2 的根目录规则一致）。
- 文件名中 `<fnv1a64>` 为 `itemKey` 的 UTF-8 字节做 FNV-1a 64 位哈希后的 16 位小写十六进制（`item-champions_xxxxxxxxxxxxxxxx.json`）；每个 `itemKey` 独立缓存，不共用条目。
- 落盘结构：`{ "cachedAt": "<ISO 8601 UTC>", "payload": { itemKey, champions, meta } }`（`payload` 不含 `cache` 字段）；先写同目录 `<文件名>.tmp` 并 `sync_all`，再 `rename` 覆盖目标；读取时忽略 `.tmp`，损坏/空文件/缺少合法 `cachedAt` 或对象 `payload` 均视为无可用缓存。
- 成功（直连抓取与归一化成功）：写入缓存，返回 `fromCache: false`、`cachedAt` 为本次写入时间；若写缓存失败，不影响主流程与返回结果，仅 `cachedAt: null`。
- 失败回退：网络错误/超时（连接 10s、单请求 20s）/HTTP 非 2xx/JSON 或 SSE 解析失败/JSON-RPC error/工具 `isError`/工具内容不是 JSON/重试后仍失败 → 若存在同 `itemKey` 的可用缓存，则不报错，返回缓存 `payload` 并置 `fromCache: true`、`cachedAt` 为该条目原写入时间；无可用缓存 → `Err(String)`。

**错误**：

- `Err("InvalidArg: itemKey 不能为空")`：`itemKey` 为空或仅空白（在发起网络请求前直接返回）。
- 抓取失败且无可用缓存：`Err("抓取装备适配英雄失败且无可用缓存: <简短原因>")`（无错误码前缀，可直接展示；`<简短原因>` 如 `MCP 返回 HTTP 503`、`请求超时`、`MCP 工具调用返回 JSON-RPC 错误: ... (code=...)`、`MCP 工具返回错误: ...`、`MCP 响应不是合法 JSON: ...` 等）。
- 前端用 `try/catch` 提示；缓存回退（`fromCache: true`）不会 reject。

**来源（op.gg 官方 MCP）**：

- 端点：`POST https://mcp-api.op.gg/mcp`（Streamable HTTP），**匿名**访问（无需 API Key），JSON-RPC 2.0，协议版本头 `MCP-Protocol-Version: 2025-06-18`；请求头含 `Content-Type: application/json`、`Accept: application/json, text/event-stream`。
- 调用流程：`initialize`（`clientInfo: { name: "tft-overlay", version: "0.1" }`）→ `notifications/initialized`（通常 202 空响应）→ `tools/call`，工具名 `tft_list_champions_for_item`，参数 `{ "item_id": "<itemKey>" }`。若 `initialize` 响应头带 `mcp-session-id`，后续请求需带同名头。
- 响应兼容 `application/json` 与 `text/event-stream`（SSE 取 `data:` 行中的 JSON，优先带 `result` / `error` 的消息）；工具结果位于 `result.content[0].text`，其内容为字符串化的 JSON 数组，需二次解析后归一化。

**变更记录**：

- 2026-12-17：在 v1 冻结后补充 `opgg_item_champions`（op.gg MCP `tft_list_champions_for_item`）命令小节，记录参数、返回结构、归一化、缓存、错误与来源；不改动既有 v1 命令与字段，前文旧条文保持原样。

---

## v1.1 追加变更（2026-12-17）：解锁条件、出装分类与装备统计命令

> 本节为 v1 冻结后**向后兼容追加**的变更，不修改上文既有命令与字段，旧条文保持原样。实现位于 `src-tauri/src/opgg.rs`；`opgg_item_stats` 已在 `src-tauri/src/lib.rs` 的 `generate_handler!` 中 opgg 命令组末尾注册（命令总数 31）。

### 1. 字段追加（2026-12-17）

- **`Champion.unlock: string[]`**（§3.4 / §3.5）：英雄解锁条件，源 `unlock` 数组（实测 1–2 条，如 `["解锁等级：7", "1件【锁子甲】配备给1个术师或射手弈子。"]`）；无需解锁的英雄输出 `[]`（不省略字段）。归一化：数组元素仅保留字符串、去除首尾空白后原样保留文案，跳过空白元素；源值为单个字符串时按单元素数组输出；缺失或其他类型输出 `[]`。`opgg_champions.champions[]` 与 `opgg_champion_detail.champion` 均包含该字段。
- **`Unit.unlock: string[]`**（§3.2 `units[]` / `flexUnits[]`）：同上；`opgg_comps`（源 `payload.tables.champions[]`）与 `opgg_comp_detail`（源详情 unit 对象）的单位均包含，无需解锁时为 `[]`。
- **`PositioningUnit.cost: number` 与 `PositioningUnit.unlock: string[]`**（§3.3）：源 `guide.positioning.units[].unit.cost`（缺失按 `0`）与 `unit.unlock`（归一化同上，缺省 `[]`）。原有 `championKey / name / cell / concentration / sampleN` 保持不变。
- **`ItemBuildItem.category: string`**（§3.5 `builds[].items[]` 与 `singleItems[].items[]`）：取装备元数据 `data.metadata.items[].category`（如 `core` / `artifact` / `radiant` / `emblem` / `support` / `component` / `synergy` / `misc`）；元数据缺少该字段时输出 `""`。原有 `key / name / imageUrl` 不变。

```ts
interface ItemBuildItem extends ItemRef {
  category: string; // 源 data.metadata.items[].category，缺失 ""
}
```

### 2. 新命令 `opgg_item_stats` —— 装备统计

**调用**：`invoke('opgg_item_stats', { region?, tier? })`（两个参数均可省略；空串或仅空白按未传处理）。

- 默认值：`region = "global"`、`tier = "PLATINUM+"`（遵循 §1.5）。源站不带 `tier` 时默认 `ALL`，后端始终下传 `region` 与 `tier`（`PLATINUM+` 编码为 `PLATINUM%2B`）。
- 数据来源：`GET https://op.gg/zh-cn/tft/meta-trends/item?region=global&tier=PLATINUM%2B`，复用现有 RSC 抓取（`RSC: 1` + 浏览器 UA + `Accept-Language`）与解析/缓存；数据对象位于 `tab == "item"` 且含 `context`、`metadata.items[]`、`items[]` 的对象。

**返回**：

```ts
interface ItemStatsResponse {
  items: ItemStat[];
  meta: ItemStatsMeta;
  cache: CacheInfo; // 同 §1.3
}

interface ItemStatsMeta {
  version: string | null; // 源 data.context.version（如 "19.1c"）
  region: string;         // 解析后的 region
  tier: string;           // 解析后的 tier
  season: number | null;  // 源 data.context.season（如 19）；缺失 null
}

interface ItemStat {
  key: string;           // 源装备 key，如 "DA_AdaptiveHelm"
  name: string;          // 中文名，来自 metadata.items
  imageUrl: string;      // https URL，来自 metadata.items，缺失 ""
  category: string;      // 源 metadata.items[].category
  totalCount: number;    // 样本对局数（整数；缺失按 0）
  winCount: number;      // 第一名场次（整数；缺失按 0）
  top4Count: number;     // 前四场次（整数；缺失按 0）
  avgPlacement: number;  // 平均名次（缺失按 0.0）
  winRate: number;       // 吃鸡率（0..1，缺失按 0.0）
  top4Rate: number;      // 前四率（0..1，缺失按 0.0）
  champions: ItemStatChampion[]; // 源 champions 透传；缺失/非数组为 []
}

interface ItemStatChampion {
  key: string;
  characterId: string;   // 英雄 key，同 Champion.key 体系
  totalCount: number;
  winCount: number;
  top4Count: number;
  avgPlacement: number;
  winRate: number;
  top4Rate: number;
}
```

**归一化要点**：

- `items` = `data.items` 统计列表与 `data.metadata.items` 按 `key` 内连接：以统计列表的源顺序稳定输出（实测 145 条，全部命中元数据）；找不到元数据的统计条目、非对象或缺少 `key` 的条目跳过；`name / imageUrl / category` 平铺自元数据。
- 数值字段保持源数值的整数/小数形态（不强制 `i64`→`f64`）；缺失或类型不符时计数字段按 `0`、比率/名次按 `0.0`；字符串数字按数值解析。`champions` 为对象数组，字段与数值原样透传（仅过滤非对象元素），实测每条 4–5 个英雄。
- `metadata.items` 或 `items` 缺失/非数组 → 解析失败（可触发缓存回退）。
- 实测分类分布：core 39 / radiant 36 / artifact 32 / emblem 22 / component 10 / support 4 / synergy 2（共 145；`misc` 无统计条目）。

**缓存**：

- 模块名 `item-stats`；缓存键 `item-stats:{region}:{tier}`（如 `item-stats:global:PLATINUM+`），每个 region/tier 组合独立缓存。
- 成功：原子写入缓存并返回 `cache: { fromCache: false, cachedAt: 本次写入时间 }`；失败（网络错误/解析失败/未找到等）：存在同键缓存时返回缓存数据并置 `cache: { fromCache: true, cachedAt: 原缓存写入时间 }`，否则返回 `Err("抓取装备统计失败且无可用缓存: <原因>")`（未找到类直接透出）。落盘结构与通用回退规则同 §6.4。

**变更记录**：

- 2026-12-17：新增 v1.1 追加小节——为 `Champion` / `Unit` / `PositioningUnit` 追加 `unlock`（`PositioningUnit` 另追加 `cost`），为 `ItemBuildItem` 追加 `category`，新增 `opgg_item_stats` 命令契约（参数、返回、归一化、缓存、默认参数）；全部为向后兼容追加，不改动旧条文。

---

## v1.2 追加变更（2026-12-18）：阵容需求徽章与排行显示口径

> 本节为 v1 冻结后**向后兼容追加**的变更，不修改既有命令、字段与缓存键，旧条文保持原样。实现位于 `src-tauri/src/opgg.rs`（`normalize_requirement_badges` / `build_comp` / `find_list_comp_requirement_badges` / `normalize_comp_from_detail`）；前端类型见 `app/src/types/comp.ts`，展示见 `app/src/components/data/RequirementBadges.tsx`。

### 1. 字段追加：`Comp.requirementBadges`

- **`Comp.requirementBadges: RequirementBadge[]`**（§3.2 `opgg_comps.comps[]` 与 §3.3 `opgg_comp_detail.comp` 均包含）：阵容需求徽章，源 `payload.value.comps[].requirementBadges` 数组。`type:"augment"` 表示英雄强化（如瑟提「爆梗重拳」），`type:"emblem"` 表示必备纹章（如「海之歌纹章」）；其他 `type` 原样保留。缺失/null/非数组时输出 `[]`（字段不省略）。

```ts
interface RequirementBadge {
  type: string;        // "augment" = 英雄强化；"emblem" = 必备纹章；其他值原样保留
  key: string;         // 源 key，如 "DA_Sett19_HeroAugment" / "DA_Oceansong19_Emblem"
  name: string;        // 中文名，如 "爆梗重拳" / "海之歌纹章"
  imageUrl: string;    // 图标 https URL，缺失 ""
  description: string; // 说明文本，缺失 ""
}
```

**归一化要点**：

- 逐项仅保留数组中的对象项（非对象跳过，保持源顺序），每个对象白名单输出 `type / key / name / imageUrl / description` 五个字段；字符串字段去除首尾空白后保留原文，缺失或非字符串补 `""`。
- **列表与详情输出一致**：列表归一化保持 op.gg 源顺序（仍为 46 条）；详情源 `initialDetail.data.comp` 没有 `requirementBadges`，后端从同响应 `payload.value.comps` 中按与 `tier/rank` 相同的匹配规则（`id == comp.id` / `deckId`，或 `labDeckId`）查找同一条目并合并其徽章；匹配不到输出 `[]`；若详情 comp 自身带 `requirementBadges` 数组则优先自身。
- **不改源顺序与缓存键**：`comps` 源顺序、各缓存键与缓存结构均不变；旧缓存缺少 `requirementBadges` 时前端按空数组降级展示，不报错。
- **实测（fixture `src-tauri/tests/fixtures/comps.txt`）**：46 条全部输出数组；9 条非空，共 9 个徽章（7 个 `augment` + 2 个 `emblem`）。抽查：`19c43bdfd1320ff6316d916db15712a3`「心之钢 瑟提」→ `{type:"augment", key:"DA_Sett19_HeroAugment", name:"爆梗重拳"}`；`973104c25a5f59ee055fe93a7f7f1d9e`「海之歌 塔莉垭/格雷福斯」→ `{type:"emblem", key:"DA_Oceansong19_Emblem", name:"海之歌纹章"}`。

### 2. 显示口径：Tier 分组内按 rank 升序（前端）

- 后端 `opgg_comps` 仍保持 op.gg 源顺序、不做重排；`integratedTier.rank` 为全局 1..46 名（S=1–4、A=5–15、B=16–25、C=26–34、D=35–46），op.gg 页面按 rank 升序（#1,#2,#3…）展示。
- 前端阵容列表按 Tier 分组（S → A → B → C → D → 未分级）后，**组内按 `rank` 升序**：有限正数优先；`rank <= 0` / 缺失 / 非有限数排在最后并保持源顺序（稳定排序）。搜索同时匹配 `requirementBadges[].name`。
- 卡片与详情头卡徽章展示文案：`augment` → `英雄强化 · {name}`，`emblem` → `必备：{name}`；图标走 `SafeImg`；悬停 `title` 为 `description`（为空回退 `name`）；无徽章不渲染占位。

**变更记录**：

- 2026-12-18：新增 v1.2 追加小节——为 `Comp` 追加 `requirementBadges`（列表/详情一致、来源与归一化、详情从列表同条目合并），记录前端组内按 rank 升序的显示口径与实测统计；全部为向后兼容追加，不改动旧条文、源顺序与缓存键。

---

## v1.3 追加变更（2026-12-18）：羁绊简介与档位效果

> 本节为 v1 冻结后**向后兼容追加**的变更，不修改既有命令、字段与缓存键，旧条文保持原样。实现位于 `src-tauri/src/opgg.rs`（`normalize_trait_levels` / `normalize_list_trait` / `normalize_detail_trait` / `CompTables::trait_effects`）；前端类型见 `app/src/types/comp.ts`（`TraitLevel`），提示逻辑见 `app/src/lib/traitEffect.ts`，展示见 `app/src/components/data/TraitChip.tsx`。

### 1. 字段追加：`Trait.description` 与 `Trait.levels`

- **`opgg_comps.comps[].traits[]` 与 `opgg_comp_detail.comp.traits[]` 均追加**：

```ts
interface TraitLevel {
  count?: number;      // 该档所需人数；仅源为严格整数时输出（小数/缺失/非数值不输出该字段，不四舍五入）
  description: string; // 该档效果原文（保留换行与 %i:xxx% 占位符）；缺失/非字符串为 ""
}

interface Trait {
  // ...原有 key / name / imageUrl / count / style 不变
  description: string;    // 羁绊简介原文（保留换行与 %i:xxx% 占位符）；缺失/非字符串为 ""
  levels: TraitLevel[];   // 各档效果；缺失/null/非数组/空为 []
}
```

**来源与归一化要点**：

- **列表**（`payload.tables.traits[comp.traits[].trait]`）：在原有 `key / name / imageUrl / count / style` 之外追加 `description`（源字符串原样，缺失/非字符串 `""`）与 `levels`（经 `normalize_trait_levels`：仅保留数组内的对象项、保持源顺序，白名单输出 `{count?, description}`；`style` 等其它源字段不透传）。
- **详情**（`initialDetail.data.comp.traits[]`）：优先取详情 trait 自身的 `description` / `levels`（同样经 `normalize_trait_levels`）；自身缺失或为空（`description` 缺失/空/仅空白，或 `levels` 归一化后为空）时按 `key` 从同响应 `payload.tables.traits` 兜底；同 key 多条目时简介取首个非空字符串、档位取首个归一化后非空的 `levels`；表中也无该 key 时输出 `""` / `[]`；响应无 `payload` 时不做兜底。
- **严格整数 count**：`levels[].count` 仅在源值为严格整数（或纯整数字符串 / 小数部分为 0 的有限数）时输出，`2.5`、`null`、非数字等整项不输出 `count` 字段（仍保留 `description`），不做四舍五入。
- **向后兼容**：仅追加字段；旧字段、各命令参数、缓存键、缓存结构、列表源顺序与条数均不变；旧缓存与旧收藏快照缺少这两个字段时，前端按 `description = ""`、`levels = []` 容错降级（显示单行基础提示）。
- **实测 fixture**（`src-tauri/tests/fixtures/comps.txt` / `comp-detail.txt`）：`tables.traits` 共 86 条 / 43 个 key，42 个简介非空（`DA_RnB19` 为 `""`）、26 个 `levels` 非空；`DA_EDM19` 简介自带 `(2)…` 文案且 `levels = []`；unique 类（如 `DA_Garen19_UniqueTrait`）`levels = []`；详情 8 条 traits 中 7 条简介非空（`DA_RnB19` 为 `""`）、5 条 `levels` 非空、3 条 unique 的 `levels = []`；`DA_Pentakill19` 在 `count = 5` 时 `style = "silver"`，当前档 `count = 5` 的描述为 `(5)35% %i:scaleAD%%i:scaleAP%，3个敌人`。

### 2. 前端展示口径（Tooltip）

- `TraitChip` 改为输出 `data-tooltip`（不再输出原生 `title`，由 `GlobalTooltip` 统一接管多行展示），依次为：
  1. 基础行：`名称 · 档位label · 数量`（等价旧 tip；`countText` 可覆盖数量展示，如对比页共同羁绊 `4/6`；`showCount=false` 时省略数量）；
  2. 未激活（`style` 为空或未知档位）或缺少 `description` / `levels` 时到此为止（旧快照退化为基础行）；
  3. 已激活：清洗后的简介（`sanitizeGameText`）；
  4. 已激活且有 `levels`：`当前档位（{count}）：{清洗后的当前档描述}`（`count <= trait.count` 的最大档）与 `下一档（{count}）：{清洗后的下一档描述}`（`count > trait.count` 的最小档）；`levels` 为空（unique / EDM 等）只显示简介；清洗后为空的简介/档位不产生空行，全部缺省时退化为基础行。
- 档位匹配始终按 `trait.count` 计算（`countText` 仅影响基础行展示）；`%i:` 占位符在简介与档位中统一经 `sanitizeGameText` 清洗，并在原有 10 项映射外补齐 `scaleDR / scaleDA / scaleSV / scaleCritMult / scaleManaRegen` 5 项中文括注。

**变更记录**：

- 2026-12-18：新增 v1.3 追加小节——为 `Trait` 追加 `description` 与 `levels`（列表来源、详情自身优先 + `tables.traits` 兜底、缺省值、严格整数 count、不透传 style），记录前端 Tooltip 多行口径与实测 fixture 统计；全部为向后兼容追加，不改动旧条文、缓存键与缓存结构。

---

## v1.4 追加变更（2026-12-18）：装备详情 `opgg_item_detail`（统计摘要 + 全量适配英雄）

> 本节为 v1 冻结后**向后兼容追加**的变更，不修改既有命令、字段与缓存键，旧条文保持原样。实现位于 `src-tauri/src/opgg.rs`（`item_detail_url` / `has_item_detail` / `extract_item_detail` / `normalize_item_detail` / `parse_item_detail_body` / `load_item_detail_at` / `opgg_item_detail`），命令注册于 `src-tauri/src/lib.rs`；前端类型见 `app/src/types/item.ts`，API 封装见 `app/src/api/opgg.ts`（`itemDetail`），hooks 见 `app/src/state/hooks/useItemDetail.ts`。

### 1. 命令契约：`opgg_item_detail`

- **数据来源**：`GET https://op.gg/zh-cn/tft/meta-trends/item/{itemKey}?region={region}&tier={tier}`（请求头 `RSC: 1`、中文 `Accept-Language`、固定 UA，同现有 RSC 抓取；源站可能 307 重定向并自动附加 `_rsc`，`reqwest` 默认跟随）。`itemKey` 作为单个路径段做 URL 编码；查询参数使用 `region` / `tier`（tier 中的 `+` 编码为 `%2B`）。`category` / `sort` / `order` / `window` 等参数对返回数据无效，只需 `region` / `tier`。
- **调用**：`invoke('opgg_item_detail', { itemKey, region?, tier? })`（Tauri 参数 `rename_all = "camelCase"`）。
  - `itemKey`：必填；trim 后为空 → `Err("InvalidArg: itemKey 不能为空")`（不发起网络请求）。非空时 trim 后再编码/请求/回显。
  - `region`：可选；空/空白按未传处理，默认 `"global"`。
  - `tier`：可选；空/空白按未传处理，默认 `"PLATINUM+"`（沿用 `DEFAULT_TIER`；装备详情页由前端显式传入当前筛选快照 tier，合成推荐页固定传 `"ALL"` 以对齐 op.gg 装备详情页无参默认）。
  - 参数回显：`meta.region` / `meta.tier` 回显规范化后的实际参数；顶层 `itemKey` 回显 trim 后入参。
- **返回**（成功）：

```ts
type ItemDetailComponentRef = ItemRef; // { key: string; name: string; imageUrl: string }

interface ItemDetailItem {
  key: string;
  name: string;
  imageUrl: string;        // https URL，缺失 ""
  description: string;     // 源描述原文（保留换行与 %i:xxx% 占位符），缺失 ""
  category: string;        // 源 category（如 "artifact" / "core"），缺失 ""
  components: ItemDetailComponentRef[]; // 由 item.compositions[] 按序 join metadata.items[]
  effects: unknown;        // 源 effects 原样透传（对象 / 数组 / null）
  statDescription: string; // 源 statDescription 原文，缺失 ""
}

interface ItemDetailStats {
  totalCount: number;   // 整数；缺失 0
  winCount: number;     // 整数；缺失 0
  top4Count: number;    // 整数；缺失 0
  avgPlacement: number; // 缺失 0.0
  winRate: number;      // 吃鸡率（0..1）；缺失 0.0
  top4Rate: number;     // 前四率（0..1）；缺失 0.0
}

interface ItemDetailChampion {
  key: string;
  characterId: string; // 同 Champion.key 体系（当前源 key === characterId）
  name: string;        // 来自 detail.data.metadata.champions join，缺失 ""
  imageUrl: string;    // 来自 metadata.champions.imageUrl（https），缺失 ""
  totalCount: number;  // 整数；缺失 0
  winCount: number;    // 整数；缺失 0
  top4Count: number;   // 整数；缺失 0
  avgPlacement: number;
  winRate: number;
  top4Rate: number;
}

interface ItemDetailMeta {
  version: string | null; // 源 detail.data.context.version（如 "19.1c"）；缺失 null
  region: string;         // 回显实际参数
  tier: string;           // 回显实际参数
  season: number | null;  // 源 detail.data.context.season（如 19）；缺失 null
}

interface ItemDetailResponse {
  itemKey: string;
  item: ItemDetailItem;
  stats: ItemDetailStats;
  champions: ItemDetailChampion[]; // 全量适配英雄，保持源顺序（按 totalCount 降序）
  meta: ItemDetailMeta;
  cache: CacheInfo;                // { fromCache: boolean; cachedAt: string | null }
}
```

### 2. 解析与归一化

- **flight 定位**：在 RSC flight 行中查找含 `detail` 的对象（`detail.data` 为对象，且 `detail.item` / `detail.stats` 为对象或行引用、`detail.champions` 为数组或行引用）。实测 `detail.item` 指向 `data.metadata.items[i]`、`detail.stats` 指向 `data.items[i]` 的行引用，`detail.champions` 为内联对象数组；`detail.status` / `detail.championsStatus` 为 `"ready"`。
- **局部还原**：仅对所需子树 `deep_resolve`：`detail.item`、`detail.stats`、`detail.champions`、`detail.data.context`、`detail.data.metadata.champions`、`detail.data.metadata.items`；**不还原整棵 `detail.data`**（避免遍历无关的大表）。`detail.status != "ready"` 视为解析失败（不写缓存；存在同键缓存时走缓存回退）。
- **`item`**：白名单输出 `key / name / imageUrl / description / category / components / effects / statDescription`。`description`、`statDescription` 保留源原文（含 `%i:xxx%` 占位符）；`effects` 原样输出（缺失 → `null`）。`components` 由 `item.compositions[]` 字符串数组按顺序逐 key 在 `data.metadata.items[]` 按 `key` join 输出 `{key,name,imageUrl}`：**保持顺序与重复项**；找不到元数据的 key 仍保留为 `{key, name:"", imageUrl:""}`；`compositions` 缺失/非数组/元素非字符串 → 跳过/空数组。
- **`stats`**：从 `detail.stats` 取 6 项数值 `totalCount / winCount / top4Count / avgPlacement / winRate / top4Rate`；保持源数值的整数/小数形态，字符串数字按数值解析；缺失/类型不符时计数按 `0`、名次/比率按 `0.0`（与 `opgg_item_stats` 的 `number_field_or` 一致）；不透传源 `stats.key / itemId / champions`。
- **`champions`**：`detail.champions[]` **全量**按源顺序输出（跳过非对象项，不去重、不重排）；对每项输出 `key / characterId / name / imageUrl` + 6 项数值（缺省同上）。`name / imageUrl` 由 `detail.data.metadata.champions[]` 按 `key` join（优先 `characterId`，为空回退 `key`）；找不到元数据时 `name = ""`、`imageUrl = ""`。
- **`meta`**：`version = context.version`（非空字符串，否则 null）；`season = context.season`（整数解析，否则 null）；`region / tier` 回显实际参数。
- **缺失元数据**：`metadata.champions` / `metadata.items` 缺失或非数组 → join 视为空表（champions 仍输出数值但 `name/imageUrl` 为 `""`；components 保留 key 且 `name/imageUrl` 为 `""`）。
- **未找到**：`is_flight_not_found` 命中（`NEXT_HTTP_ERROR_FALLBACK;404` / `NEXT_NOT_FOUND`，如非法 key `__invalid__` 返回 HTTP 200 flight 404）→ `Err("未找到该装备（itemKey={itemKey}）")`，不写缓存；无缓存时由 `fetch_with_cache` 直接透出（不加「抓取失败且无可用缓存」前缀）。
- **实测 fixture**（`src-tauri/tests/fixtures/item-detail.txt`，`DA_Artifact_GoldCollector` / `region=global` / `tier=DIAMOND+`，2026-12-18 抓取）：`item.name = 金币收集者`、`category = artifact`、`description` 含 `%i:goldCoins%`、`statDescription` 含 `%i:scaleAD%`、`components = []`（神器无配方）、`effects = {ExecuteThreshold:0.12, AttackDamage:0.35, CriticalStrikeChance:0.2, GoldDropChance:0.25}`；`stats = {totalCount:9407, winCount:1626, top4Count:5686, avgPlacement:3.95, winRate:0.1729, top4Rate:0.6044}`；`champions` 71 条（全量、按 totalCount 降序，首条 `DA_Jhin19` 烬 totalCount 1253，末条 `DA_DrMundo19` 蒙多医生；71 条 name/imageUrl 全部非空）；`meta = {version:"19.1c", region:"global", tier:"DIAMOND+", season:19}`。同 key 的 champions 条数随 tier 变化：DIAMOND+ 71 / PLATINUM+ 92 / ALL 94。

### 3. 缓存

- 模块名 `item-detail`；缓存键 `item-detail:{itemKey}:{region}:{tier}`（trim 后的 itemKey + 实际 region/tier），每个组合独立缓存，落盘结构与通用回退规则同 §6.4（`{ cachedAt, payload }`，FNV-1a 64 位文件名 `item-detail_<16hex>.json`）。
- 成功：原子写入缓存并返回 `cache: { fromCache: false, cachedAt: 本次写入时间 }`；失败（网络错误/解析失败/`status != ready`/未找到）：命中同键缓存时返回缓存 payload 与 `cache: { fromCache: true, cachedAt: 原缓存写入时间 }`，否则返回中文 `Err`（普通失败 `抓取装备详情失败且无可用缓存: <原因>`；未找到类直接透出 `未找到该装备（itemKey=...）`）。404 结果不会写入缓存。

### 4. 旧命令与前端数据源切换

- **`opgg_item_champions`（op.gg MCP，`src-tauri/src/opgg_mcp.rs`）保留**：命令仍注册于 `generate_handler!`，后端实现与测试不变（旧缓存 `item-champions_<hash>.json` 不再被新 UI 使用）。
- **新 UI 不再调用任何 MCP 命令**：装备详情的「适配英雄排行（op.gg）」与合成推荐的「适配英雄（op.gg）」均改用 `opgg_item_detail`；`app/src/api/opgg.ts` 已移除 `itemChampions` 封装并新增 `itemDetail(itemKey, { region?, tier? })`。
  - 装备详情页：`ItemsPage` 透传筛选快照 `region / tier` 给 `ItemDetailView`，`useItemDetail(itemKey, { region, tier }, '加载装备详情失败：')` 请求；`ItemChampionsSection` 展示统计摘要（`StatsGrid`：场次/吃鸡率/前四率/平均名次 + 版本/段位/区域/缓存时间，中文标签用 `lib/labels.ts`）和适配英雄列表（初始前 10 名，可展开全部；`McpHeroRow` 优先使用条目自带 `name/imageUrl`，缺失回退缓存英雄解析；来源行 `数据来源：op.gg 装备详情 · meta-trends/item/{itemKey}`）。
  - 合成推荐页：`RecommendPage` 用 `useItemDetailMap(filters.region, 'ALL')`；`CraftChampionsPanel` 懒加载（首次展开才请求、每 key 成功加载一次、失败重试、默认前 5 名可展开更多），来源与缓存提示同上。
- 前端类型：`app/src/types/item.ts` 移除旧 `ItemChampions*` 类型，新增 `ItemDetailComponentRef / ItemDetailItem / ItemDetailStats / ItemDetailChampion / ItemDetailMeta / ItemDetailResponse`。

**变更记录**：

- 2026-12-18：新增 v1.4 追加小节——新增 `opgg_item_detail` 命令（来源 URL、参数默认、v1.4 返回结构与归一化、`item-detail:{itemKey}:{region}:{tier}` 缓存、404/非 ready 行为、fixture 实测）；记录旧 `opgg_item_champions`（MCP）保留但新 UI 两类适配英雄数据源统一改为 `opgg_item_detail`；全部为向后兼容追加，不改动旧条文、旧命令、旧缓存键与缓存结构。

---

## v1.5 追加变更（2026-12-18）：阵容详情扩展字段（variants / situational / timeline / itemPriority 等）

> 本节为 v1 冻结后**向后兼容追加**的变更，不修改既有命令、既有字段与缓存键，旧条文保持原样。后端 `opgg_comp_detail` 在原有 `{comp, positioning, meta, cache}` 基础上新增可选字段（缺失为空默认）。前端类型见 `app/src/types/comp.ts`（`CompDetailResponse` 及新增接口）。

### 1. `opgg_comp_detail` 返回追加字段（均可选）

- `variants?: CompVariant[]`：变体阵容，缺省 `[]`。元素 `{ id, sourceKind, teamCode?, units, share?, count?, avgPlacement?, role?, label?, level?, addedUnits?, removedUnits?, stage? }`，`units/addedUnits/removedUnits` 复用 `Unit` 结构。
- `situationalUnits?: CompSituationalUnit[]`：情境/灵活单位，缺省 `[]`。元素 `{ unit, share?, count?, avgPlacement? }`。
- `coreComponents?: CompCoreComponent[]`：核心散件，缺省 `[]`。元素 `{ item, copies }`（`item` 复用 `ItemRef`）。
- `artifacts?: CompArtifact[]`：神器优先，缺省 `[]`。元素 `{ item, unit?, holdRate?, count?, avgPlacement?, necessity?, delta?, deckCount? }`。
- `timeline?: CompTimeline`：升级时间线，缺省 `{ available: false, levels: [] }`。结构 `{ available, reason?, count?, levels: [{ level, stage?, count?, averageRolls?, roundWinRate?, units: [{ unit, appearanceRate? }] }] }`。
- `itemPriority?: CompItemPriority[]`：装备优先级，缺省 `[]`。元素 `{ unit, priority?, dependency?, count?, core[], important[], optional[], artifact[], radiant[] }`；每个 item pick 字段均可选（`item/itemCategory/delta/deltaText/holdRate/count/avgPlacement/estimate/holdText/scoreKind/scoreValue`）。
- `emblems?: CompEmblem[]`：纹章推荐，缺省 `[]`。元素 `{ items, share?, count?, avgPlacement?, delta?, wearerStats? }`（`items` 为 `ItemRef[]`）。
- `recommendedAugments?: CompRecommendedAugments`：推荐强化（best-effort），缺省 `{ silver: [], gold: [], prismatic: [] }`。

### 2. 兼容性

- 仅追加可选字段；既有 `comp/positioning/meta/cache` 的结构与语义不变。
- 旧缓存/旧前端消费方缺少新字段时按缺省空值容错（不报错）；前端类型将新增字段标为可选。

**变更记录**：

- 2026-12-18：新增 v1.5 追加小节——记录 `opgg_comp_detail` 返回的 8 个可选扩展字段（variants/situationalUnits/coreComponents/artifacts/timeline/itemPriority/emblems/recommendedAugments）的结构、可选性与缺省空值；全部为向后兼容追加，不改动旧条文、旧命令、旧字段与缓存结构。

---

## v1.6 追加变更（2026-12-22）：阵容列表补丁版本筛选（version / runId）

> 本节为 v1 冻结后**向后兼容追加**的变更：`opgg_comps`、`opgg_comp_detail`、`opgg_read_cache` 新增可选参数 `version` / `runId`，用于切换 op.gg 阵容列表的历史补丁。不传时行为与旧版完全一致（最新补丁），旧命令名、既有字段保持不变。

### 1. 参数

- `version?: string`、`runId?: string`：来自 `meta.patches[].version` / `meta.patches[].runId`；空串或仅空白按未传处理。
- 非空时 URL 查询串追加 `("version", v), ("runId", r)`（`reqwest` 自动编码）；缺省不追加。
- 前端调用示例：`invoke('opgg_comps', { region, tier, window, version: p.version, runId: p.runId })`；详情与只读缓存传入同一组参数。

### 2. 缓存键

- 阵容列表：`comps:{region}:{tier}:{window}:{version|-}:{runId|-}`。
- 阵容详情：`comp-detail:{region}:{tier}:{window}:{deckId}:{version|-}:{runId|-}`。
- `version` / `runId` 缺失时用 `-` 占位，因此“最新补丁”键为 `comps:global:PLATINUM+:72:-:-`。
- 旧键（无补丁后缀，如 `comps:global:PLATINUM+:72`）视为无效数据：新命令不会读取；下一次成功抓取时由现有清理逻辑删除（`comps` 模块清理会删除同模块其它键；`comp-detail` 旧键以 `:deckId` 结尾，仍可被同 deck 清理匹配删除）。

### 3. `CompsMeta.patches`

- 来源：`metadata.active`（当前补丁）、`metadata.archives[]`（历史补丁）、`metadata.currentPatch`（active 身份缺失时的兜底标记）。
- 元素结构：`{ patch: string | null, version: string | null, runId: string | null, active: boolean }`；`version` 取自 `artifactVersion`。
- `active` 条目排在最前，`archives` 按源顺序跟随；完全相同的 `(patch, version, runId)` 去重；非对象或三个字段全缺失的条目跳过。
- `metadata` 缺失/非对象时输出 `[]`（字段始终存在，前端可安全遍历）。
- `opgg_comp_detail` 的 `meta` 同样包含 `patches`。

**变更记录**：

- 2026-12-22：新增 v1.6 追加小节——记录 `opgg_comps` / `opgg_comp_detail` / `opgg_read_cache` 的可选 `version`/`runId` 参数、补丁缓存键格式与 `CompsMeta.patches` 结构；缺省参数行为不变，属向后兼容追加。
