import type { CacheInfo, CompsMeta, ItemRef, RoleKey, TierKey, TraitStyle, UnlockList } from './common';

/** 阵容排行列表 / 详情中的单个阵容（收藏即保存整份 Comp 快照）。 */
export interface Comp {
  /** 源 comp.id（如 "c346665542db057e4dda38b7cf2f5843"）；也是 opgg_comp_detail 的 deckId */
  id: string;
  /** 阵容名，如 "编舞师 莫德凯撒/梅尔" */
  name: string;
  /** 源 integratedTier.tier，如 "S"（归一化后等价 TierKey | string） */
  tier: TierKey | string;
  /** 源 integratedTier.rank，整数名次（1 为最前） */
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
  /** op.gg 综合评分 */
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

/** opgg_comp_detail 返回。 */
export interface CompDetailResponse {
  comp: Comp;
  positioning: Positioning;
  meta: CompsMeta;
  cache: CacheInfo;
}
