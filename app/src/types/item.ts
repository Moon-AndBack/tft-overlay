import type { CacheInfo, ItemRef, SimpleMeta } from './common';

/** 装备分类（Item.category 原始值为 string，这里列出已知取值）。 */
export type ItemCategory =
  | 'component'
  | 'core'
  | 'radiant'
  | 'artifact'
  | 'emblem'
  | 'support'
  | 'synergy'
  | 'misc';

/** 装备图鉴条目（opgg_items_guide）。 */
export interface Item {
  key: string;
  name: string;
  /** https URL，缺失 "" */
  imageUrl: string;
  /** 保留源文本 */
  description: string;
  /** 源 category，如 "component" / "core" / "radiant" / "artifact" / "emblem" 等 */
  category: ItemCategory | string;
  /** 合成所需基础件（已解析为对象，保留重复项）；空数组 = 不可合成或本身是基础件 */
  components: ItemRef[];
  /** 源 isUncraftable，缺失按 false */
  isUncraftable: boolean;
}

/** opgg_items_guide 返回。 */
export interface ItemsGuideResponse {
  /** 全部装备（含基础件） */
  items: Item[];
  /** 基础装备子集：items 中 category === "component" 的项，结构完全相同 */
  components: Item[];
  meta: SimpleMeta;
  cache: CacheInfo;
}

/** opgg_item_stats 返回的 meta。 */
export interface ItemStatsMeta {
  /** 源 data.context.version（如 "19.1c"） */
  version: string | null;
  /** 解析后的 region */
  region: string;
  /** 解析后的 tier */
  tier: string;
  /** 源 data.context.season（如 19）；缺失 null */
  season: number | null;
}

/** 装备统计中透传的英雄条目。 */
export interface ItemStatChampion {
  key: string;
  /** 英雄 key，同 Champion.key 体系 */
  characterId: string;
  totalCount: number;
  winCount: number;
  top4Count: number;
  avgPlacement: number;
  winRate: number;
  top4Rate: number;
}

/** 装备统计排行条目（opgg_item_stats.items[]）。 */
export interface ItemStat {
  /** 源装备 key，如 "DA_AdaptiveHelm" */
  key: string;
  /** 中文名，来自 metadata.items */
  name: string;
  /** https URL，来自 metadata.items，缺失 "" */
  imageUrl: string;
  /** 源 metadata.items[].category */
  category: ItemCategory | string;
  /** 样本对局数（整数；缺失按 0） */
  totalCount: number;
  /** 第一名场次（整数；缺失按 0） */
  winCount: number;
  /** 前四场次（整数；缺失按 0） */
  top4Count: number;
  /** 平均名次（缺失按 0） */
  avgPlacement: number;
  /** 吃鸡率（0..1，缺失按 0） */
  winRate: number;
  /** 前四率（0..1，缺失按 0） */
  top4Rate: number;
  /** 源 champions 透传；缺失/非数组为 [] */
  champions: ItemStatChampion[];
}

/** opgg_item_stats 返回。 */
export interface ItemStatsResponse {
  items: ItemStat[];
  meta: ItemStatsMeta;
  cache: CacheInfo;
}

/** opgg_item_detail.item.components[]：合成散件引用（复用 ItemRef）。 */
export type ItemDetailComponentRef = ItemRef;

/** opgg_item_detail.item：装备基础信息（description 保留原文，effects 原样透传）。 */
export interface ItemDetailItem {
  key: string;
  name: string;
  /** https URL，缺失 "" */
  imageUrl: string;
  /** 源描述原文（保留换行与 %i:xxx% 占位符），缺失 "" */
  description: string;
  /** 源 category，与 Item.category 同体系 */
  category: ItemCategory | string;
  /** 合成所需散件：按源 compositions 顺序从 metadata.items join；找不到的保留 key 且 name/imageUrl 为 "" */
  components: ItemDetailComponentRef[];
  /** 源 effects 原样（对象 / 数组 / null） */
  effects: unknown;
  /** 源 statDescription 原文，缺失 "" */
  statDescription: string;
}

/** opgg_item_detail.stats：装备统计摘要。 */
export interface ItemDetailStats {
  totalCount: number;
  winCount: number;
  top4Count: number;
  avgPlacement: number;
  winRate: number;
  top4Rate: number;
}

/** opgg_item_detail.champions[]：全量适配英雄（已 join metadata.champions 的 name/imageUrl）。 */
export interface ItemDetailChampion {
  key: string;
  /** 英雄 key，同 Champion.key 体系（当前源与 key 相同） */
  characterId: string;
  /** 中文名，来自 metadata.champions，缺失 "" */
  name: string;
  /** https URL，来自 metadata.champions，缺失 "" */
  imageUrl: string;
  totalCount: number;
  winCount: number;
  top4Count: number;
  avgPlacement: number;
  winRate: number;
  top4Rate: number;
}

/** opgg_item_detail 返回的 meta。 */
export interface ItemDetailMeta {
  /** 源 data.context.version（如 "19.1c"）；缺失 null */
  version: string | null;
  /** 回显实际 region 参数 */
  region: string;
  /** 回显实际 tier 参数 */
  tier: string;
  /** 源 data.context.season（如 19）；缺失 null */
  season: number | null;
}

/** opgg_item_detail 返回（v1.4）：装备详情 + 统计摘要 + 全量适配英雄。 */
export interface ItemDetailResponse {
  /** 回显 trim 后的 itemKey 入参 */
  itemKey: string;
  item: ItemDetailItem;
  stats: ItemDetailStats;
  champions: ItemDetailChampion[];
  meta: ItemDetailMeta;
  cache: CacheInfo;
}

/** 装备页列表模式：图鉴 / 排行。 */
export type ItemsListMode = 'guide' | 'rank';
