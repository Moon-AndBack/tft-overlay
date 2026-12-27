import type { CacheInfo, CompsMeta, ItemRef, RoleKey, TierKey, TraitStyle, UnlockList } from './common';

/** 阵容排行列表 / 详情中的单个阵容（收藏即保存整份 Comp 快照）。 */
export interface Comp {
  /** 源 comp.id（如 "c346665542db057e4dda38b7cf2f5843"）；也是 opgg_comp_detail 的 deckId */
  id: string;
  /** 阵容名，如 "编舞师 莫德凯撒/梅尔" */
  name: string;
  /** 按平均名次(avgPlacement)计算的等级，如 "S"/"A"/"B"/"C"/"D"；缺失时为 "?" */
  tier: TierKey | string;
  /** 保留字段（当前固定为 0，不再使用 op.gg 综合排名） */
  rank: number;
  stats: CompStats;
  /** 阵容总费用，缺失按 0 */
  cost: number;
  /** 推荐等级（源 strategyLevel / level，如 9）；缺失 null */
  level: number | null;
  /** 是否赌狗/重抽阵容，缺失按 false */
  isReroll: boolean;
  /** 难度（源为数字，如 1..5）；缺失 null */
  difficulty: number | null;
  /** 源 teamCode，缺失 "" */
  teamCode: string;
  /** 主力/成型单位（含装备） */
  units: Unit[];
  /** 灵活位单位，结构同 units；无则 [] */
  flexUnits: Unit[];
  /** 羁绊（已展开名称/图标/计数/样式） */
  traits: Trait[];
  /** 需求徽章（v1.2 追加：英雄强化 / 必备纹章；旧收藏快照缺失时按 [] 容错） */
  requirementBadges: RequirementBadge[];
}

/** 阵容需求徽章（v1.2 追加；源 payload.value.comps[].requirementBadges）。 */
export interface RequirementBadge {
  /** 徽章类型：augment = 英雄强化，emblem = 必备纹章；其他值保留原样 */
  type: string;
  /** 源 key，如 "DA_Sett19_HeroAugment" */
  key: string;
  /** 中文名，如 "爆梗重拳" / "海之歌纹章" */
  name: string;
  /** 图标 https URL，缺失 "" */
  imageUrl: string;
  /** 说明文本，缺失 "" */
  description: string;
}

/** 阵容统计指标（比率为 0..1 小数；其余源字段原样透传）。 */
export interface CompStats {
  /** 平均名次 */
  avgPlacement: number;
  /** 吃鸡率（0..1） */
  winRate: number;
  /** 前二率（0..1） */
  top2Rate: number;
  /** 前四率（0..1） */
  top4Rate: number;
  /** 选取率（0..1） */
  pickRate: number;
  /** 该阵容样本对局数 */
  count: number;
  /** 源数据评分字段（原样透传，当前 UI 不展示） */
  score: number;
  /** op.gg 原始 stats 的其余字段原样透传（如 tier、pickRatePerLobby、smallSample） */
  [key: string]: unknown;
}

/** 阵容单位（units / flexUnits 元素）。 */
export interface Unit {
  /** 英雄 key，如 "DA_Garen19"（与 opgg_champions 的 key 同体系） */
  key: string;
  /** 中文名 */
  name: string;
  /** 头像/原图 https URL，缺失 "" */
  imageUrl: string;
  /** 费用，缺失按 0 */
  cost: number;
  /** 推荐装备（已展开为对象；可为 []；可重复，如双同件） */
  items: ItemRef[];
  /** 目标星级 1/2/3；缺失按 1 */
  star: number;
  /** 源 role，如 "carry" / "tank" / "cap" / "other"，缺失 "" */
  role: RoleKey | string;
  /** 是否核心单位，缺失按 false */
  isCore: boolean;
  /** 源 priority，非核心单位通常为 null */
  priority: number | null;
  /** 解锁条件（v1.1 追加）；无需解锁时 [] */
  unlock: UnlockList;
}

/** 羁绊档位效果（v1.3 追加；源 `levels[]`，count 仅整数保留，description 原样保留占位符/换行）。 */
export interface TraitLevel {
  /** 该档所需激活人数（后端仅保留严格整数；前端按有限数字容错） */
  count: number;
  /** 该档效果文案（已由前端 sanitizeGameText 清洗后展示） */
  description: string;
}

/** 阵容羁绊（已展开）。 */
export interface Trait {
  /** 羁绊 key，如 "DA_Pentakill19" */
  key: string;
  /** 中文名 */
  name: string;
  /** 羁绊图标 https URL，缺失 "" */
  imageUrl: string;
  /** 激活人数，缺失按 0 */
  count: number;
  /** 羁绊样式名，如 "bronze" / "silver" / "gold" / "prismatic" / "unique"；匹配不到为 "" */
  style: TraitStyle | string;
  /** 羁绊简介（v1.3 追加；旧快照缺失按 "" 容错） */
  description: string;
  /** 各档位效果（v1.3 追加；旧快照缺失/非数组按 [] 容错，unique 类为空数组） */
  levels: TraitLevel[];
}

/** 棋盘行显示顺序：缺省 front_to_back（row0 在最上排并标“前排”）。 */
export type DisplayRowOrder = 'front_to_back' | 'back_to_front';

/** 站位参考数据（opgg_comp_detail.positioning）。 */
export interface Positioning {
  /** 是否有可用站位样本；false 时 units 必为 [] */
  available: boolean;
  /** 列数（契约固定 7；渲染侧按 1..12 容错） */
  columns: number;
  /** 行数（契约固定 4；渲染侧按 1..8 容错） */
  rows: number;
  /** 站位样本（顺序不作强制约定，前端按 championKey 匹配） */
  units: PositioningUnit[];
  /** 可选：显示行顺序（back_to_front 时翻转显示行顺序） */
  displayRowOrder?: DisplayRowOrder;
}

/** 单个站位样本（v1.1 追加 cost / unlock）。 */
export interface PositioningUnit {
  /** 英雄 key（同 Unit.key） */
  championKey: string;
  /** 中文名 */
  name: string;
  /** 棋盘格编号，整数 0..rows*cols-1，行优先：row = floor(cell / cols)，col = cell % cols */
  cell: number;
  /** 站位集中度，0..1 小数 */
  concentration: number;
  /** 该格站位样本数 */
  sampleN: number;
  /** 费用（v1.1 追加，源 guide.positioning.units[].unit.cost，缺失按 0） */
  cost: number;
  /** 解锁条件（v1.1 追加，源 unit.unlock，缺省 []） */
  unlock: UnlockList;
}

/** opgg_comps 返回。 */
export interface CompsResponse {
  comps: Comp[];
  meta: CompsMeta;
  cache: CacheInfo;
}

/** 阵容变体（v1.5 追加；opgg_comp_detail.variants[]）。 */
export interface CompVariant {
  id: string;
  sourceKind: string;
  teamCode?: string;
  /** 单位列表（复用详情 Unit 结构） */
  units: Unit[];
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

/** 情境/灵活单位（v1.5 追加；opgg_comp_detail.situationalUnits[]）。 */
export interface CompSituationalUnit {
  unit: Unit;
  share?: number;
  count?: number;
  avgPlacement?: number;
}

/** 核心散件（v1.5 追加；opgg_comp_detail.coreComponents[]）。 */
export interface CompCoreComponent {
  item: ItemRef;
  copies: number;
}

/** 神器优先项（v1.5 追加；opgg_comp_detail.artifacts[]）。 */
export interface CompArtifact {
  item: ItemRef;
  unit?: Unit;
  holdRate?: number;
  count?: number;
  avgPlacement?: number;
  necessity?: number;
  delta?: number;
  deckCount?: number;
}

/** 升级时间线单位（v1.5 追加）。 */
export interface CompTimelineUnit {
  unit: Unit;
  appearanceRate?: number;
}

/** 升级时间线等级（v1.5 追加）。 */
export interface CompTimelineLevel {
  level: number;
  stage?: string;
  count?: number;
  averageRolls?: number;
  roundWinRate?: number;
  units: CompTimelineUnit[];
}

/** 升级时间线（v1.5 追加；opgg_comp_detail.timeline）。 */
export interface CompTimeline {
  available: boolean;
  reason?: string;
  count?: number;
  levels: CompTimelineLevel[];
}

/** 装备优先级中的单个物品选项（v1.5 追加）。 */
export interface CompItemPick {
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

/** 装备优先级（v1.5 追加；opgg_comp_detail.itemPriority[]）。 */
export interface CompItemPriority {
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

/** 纹章推荐（v1.5 追加；opgg_comp_detail.emblems[]）。 */
export interface CompEmblem {
  items: ItemRef[];
  share?: number;
  count?: number;
  avgPlacement?: number;
  delta?: number;
  wearerStats?: unknown;
}

/** 推荐强化分档（v1.5 追加；opgg_comp_detail.recommendedAugments）。 */
export interface CompRecommendedAugments {
  silver: unknown[];
  gold: unknown[];
  prismatic: unknown[];
}

/** opgg_comp_detail 返回。 */
export interface CompDetailResponse {
  comp: Comp;
  positioning: Positioning;
  meta: CompsMeta;
  cache: CacheInfo;
  /** 变体阵容（v1.5 追加，可选；缺省 []） */
  variants?: CompVariant[];
  /** 情境/灵活单位（v1.5 追加，可选；缺省 []） */
  situationalUnits?: CompSituationalUnit[];
  /** 核心散件（v1.5 追加，可选；缺省 []） */
  coreComponents?: CompCoreComponent[];
  /** 神器优先（v1.5 追加，可选；缺省 []） */
  artifacts?: CompArtifact[];
  /** 升级时间线（v1.5 追加，可选；缺省 { available: false, levels: [] }） */
  timeline?: CompTimeline;
  /** 装备优先级（v1.5 追加，可选；缺省 []） */
  itemPriority?: CompItemPriority[];
  /** 纹章推荐（v1.5 追加，可选；缺省 []） */
  emblems?: CompEmblem[];
  /** 推荐强化（v1.5 追加，可选；缺省 { silver: [], gold: [], prismatic: [] }） */
  recommendedAugments?: CompRecommendedAugments;
}
