/**
 * op.gg 数据命令封装（参数 key 一律 camelCase，可选参数自动省略）。
 * 返回类型与 docs/api-contract.md 对应。
 */
import type {
  AugmentsResponse,
  ChampionDetailResponse,
  ChampionsResponse,
  CompDetailResponse,
  CompsResponse,
  ItemsGuideResponse,
  ItemStatsResponse,
  ItemDetailResponse,
} from '../types';
import { TftApiError } from './errors';
import { invoke, pickDefined } from './client';

export interface CompsParams {
  region?: string;
  tier?: string;
  window?: string;
  /** 历史补丁 op.gg version（最新补丁省略） */
  version?: string;
  /** 历史补丁快照 runId（最新补丁省略） */
  runId?: string;
}

export interface CompDetailParams {
  region?: string;
  tier?: string;
  window?: string;
}

export interface ChampionsParams {
  region?: string;
}

export interface ChampionDetailParams {
  region?: string;
  tier?: string;
}

export interface ItemStatsParams {
  region?: string;
  tier?: string;
}

export interface ItemDetailParams {
  region?: string;
  tier?: string;
}

/** 阵容排行列表：opgg_comps → { comps, meta, cache }；version/runId 仅历史补丁时传。 */
export function comps(params?: CompsParams): Promise<CompsResponse> {
  return invoke<CompsResponse>(
    'opgg_comps',
    pickDefined(params, ['region', 'tier', 'window', 'version', 'runId']),
  );
}

/** 阵容详情与站位：opgg_comp_detail（deckId 必填）→ { comp, positioning, meta, cache } */
export function compDetail(deckId: string, params?: CompDetailParams): Promise<CompDetailResponse> {
  const id = typeof deckId === 'string' ? deckId.trim() : '';
  if (!id) {
    return Promise.reject(
      new TftApiError('缺少必填参数 deckId', { code: 'BAD_ARGS', command: 'opgg_comp_detail' }),
    );
  }
  return invoke<CompDetailResponse>('opgg_comp_detail', {
    deckId: id,
    ...pickDefined(params, ['region', 'tier', 'window']),
  });
}

/** 英雄排行列表：opgg_champions → { champions, meta, cache } */
export function champions(params?: ChampionsParams): Promise<ChampionsResponse> {
  return invoke<ChampionsResponse>('opgg_champions', pickDefined(params, ['region']));
}

/** 英雄详情：opgg_champion_detail（championKey 必填）→ { champion, stats, builds, singleItems, meta, cache } */
export function championDetail(
  championKey: string,
  params?: ChampionDetailParams,
): Promise<ChampionDetailResponse> {
  const key = typeof championKey === 'string' ? championKey.trim() : '';
  if (!key) {
    return Promise.reject(
      new TftApiError('缺少必填参数 championKey', {
        code: 'BAD_ARGS',
        command: 'opgg_champion_detail',
      }),
    );
  }
  return invoke<ChampionDetailResponse>('opgg_champion_detail', {
    championKey: key,
    ...pickDefined(params, ['region', 'tier']),
  });
}

/** 强化符文梯度：opgg_augments（无参数）→ { augments, meta, cache } */
export function augments(): Promise<AugmentsResponse> {
  return invoke<AugmentsResponse>('opgg_augments');
}

/** 装备图鉴：opgg_items_guide（无参数）→ { items, components, meta, cache } */
export function itemsGuide(): Promise<ItemsGuideResponse> {
  return invoke<ItemsGuideResponse>('opgg_items_guide');
}

/** 装备统计排行：opgg_item_stats → { items, meta, cache } */
export function itemStats(params?: ItemStatsParams): Promise<ItemStatsResponse> {
  return invoke<ItemStatsResponse>('opgg_item_stats', pickDefined(params, ['region', 'tier']));
}

/** 装备详情（统计摘要与全量适配英雄）：opgg_item_detail（itemKey 必填，region/tier 可选）→ v1.4 返回结构 */
export function itemDetail(itemKey: string, params?: ItemDetailParams): Promise<ItemDetailResponse> {
  const key = typeof itemKey === 'string' ? itemKey.trim() : '';
  if (!key) {
    return Promise.reject(
      new TftApiError('缺少必填参数 itemKey', { code: 'BAD_ARGS', command: 'opgg_item_detail' }),
    );
  }
  return invoke<ItemDetailResponse>('opgg_item_detail', {
    itemKey: key,
    ...pickDefined(params, ['region', 'tier']),
  });
}

/** `opgg_read_cache` 支持的 kind（与 8 个数据命令一一对应）。 */
export type CacheKind =
  | 'comps'
  | 'compDetail'
  | 'champions'
  | 'championDetail'
  | 'augments'
  | 'itemsGuide'
  | 'itemStats'
  | 'itemDetail';

/** kind → 对应数据命令命中时返回的 payload 类型。 */
export interface CachePayloadMap {
  comps: CompsResponse;
  compDetail: CompDetailResponse;
  champions: ChampionsResponse;
  championDetail: ChampionDetailResponse;
  augments: AugmentsResponse;
  itemsGuide: ItemsGuideResponse;
  itemStats: ItemStatsResponse;
  itemDetail: ItemDetailResponse;
}

export interface ReadCacheParams {
  /** 详情类 kind 的实体 id（compDetail 的 deckId / championDetail 的 championKey / itemDetail 的 itemKey）。 */
  id?: string;
  region?: string;
  tier?: string;
  window?: string;
}

/**
 * 只读本地磁盘缓存（不联网、不触发抓取）：opgg_read_cache
 * - 命中：返回该 kind 对应数据命令的 payload（`cache.fromCache=true` 且带 `cachedAt`）
 * - 未命中：返回 null（详情类 kind 缺 id 时视为未命中）
 */
export function readCache<K extends CacheKind>(
  kind: K,
  params?: ReadCacheParams,
): Promise<CachePayloadMap[K] | null> {
  const normalized = typeof kind === 'string' ? kind.trim() : '';
  if (!normalized) {
    return Promise.reject(
      new TftApiError('缺少必填参数 kind', { code: 'BAD_ARGS', command: 'opgg_read_cache' }),
    );
  }
  return invoke<CachePayloadMap[K] | null>('opgg_read_cache', {
    kind: normalized,
    ...pickDefined(params, ['id', 'region', 'tier', 'window']),
  });
}
