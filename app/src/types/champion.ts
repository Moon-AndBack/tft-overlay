import type { CacheInfo, ChampionMeta, ItemRef, UnlockList } from './common';

/** 英雄排行列表 / 详情中的英雄（opgg_champions / opgg_champion_detail.champion）。 */
export interface Champion {
  /** 英雄 key，如 "DA_19_Ahri"；详情命令的 championKey 用它 */
  key: string;
  /** 中文名 */
  name: string;
  /** 费用，缺失按 0 */
  cost: number;
  /** 头像/棋子图 https URL（优先 tile 图），缺失 "" */
  imageUrl: string;
  /** 羁绊引用，至少含 name；源有 key/imageUrl 时带上 */
  traits: TraitRef[];
  /** 对局表现统计（无数据时各数值为 0） */
  stats: ChampionStats;
  /** 技能信息 */
  ability: Ability;
  /** 源 role，如 "APCaster"；缺失 "" */
  role: string;
  /** 解锁条件（v1.1 追加）；无需解锁时 [] */
  unlock: UnlockList;
}

/** 英雄羁绊引用（可选字段存在才带上，不输出 null）。 */
export interface TraitRef {
  key?: string;
  name: string;
  imageUrl?: string;
}

/** 英雄技能信息。 */
export interface Ability {
  /** 技能名，缺失 "" */
  name: string;
  /** 技能描述（保留源文本），缺失 "" */
  description: string;
  /** 技能图标 https URL，缺失 "" */
  imageUrl: string;
}

/** 英雄对局表现统计（比率为 0..1 小数）。 */
export interface ChampionStats {
  /** 样本对局数 */
  totalCount: number;
  /** 第一名场次 */
  winCount: number;
  /** 前四场次 */
  top4Count: number;
  /** 平均名次 */
  avgPlacement: number;
  /** 吃鸡率（0..1） */
  winRate: number;
  /** 前四率（0..1） */
  top4Rate: number;
}

/** 出装排行条目中的单件装备（v1.1 追加 category）。 */
export interface ItemBuildItem extends ItemRef {
  /** 源 data.metadata.items[].category，如 "core" / "artifact" / "radiant" / "emblem"；缺失 "" */
  category: string;
}

/** 多件装备组合排行 / 单件装备排行条目。 */
export interface ItemBuild {
  /** 已展开的装备对象；builds 通常 2~3 件，singleItems 为 1 件；可重复 */
  items: ItemBuildItem[];
  /** 源字段 itemCount：该出装组合的样本对局数（不是 items.length）；缺失按 0 */
  itemCount: number;
  /** 该英雄总样本数 */
  totalChampionCount: number;
  /** 组合样本数（通常与 itemCount 相同） */
  totalCount: number;
  /** 第一名场次 */
  winCount: number;
  /** 前四场次 */
  top4Count: number;
  /** 平均名次 */
  avgPlacement: number;
  /** 吃鸡率（0..1） */
  winRate: number;
  /** 前四率（0..1） */
  top4Rate: number;
}

/** opgg_champions 返回。 */
export interface ChampionsResponse {
  champions: Champion[];
  meta: ChampionMeta;
  cache: CacheInfo;
}

/** opgg_champion_detail 返回。 */
export interface ChampionDetailResponse {
  /** 结构同 Champion；stats 与顶层 stats 相同 */
  champion: Champion;
  stats: ChampionStats;
  /** 多件装备组合排行 */
  builds: ItemBuild[];
  /** 单件装备排行（items 只有 1 个元素） */
  singleItems: ItemBuild[];
  meta: ChampionMeta;
  cache: CacheInfo;
}

/** 英雄详情 / 推荐页出装列表来源 tab 键（套装 = builds / 单装 = singleItems）。 */
export type BuildListTabKey = 'builds' | 'items';
