/**
 * opgg 数据内存缓存（与旧版 store 的缓存部分等价：key 格式与 { response, fetchedAt } 形状一致）。
 * 不包含收藏 / 筛选 / 对比篮（那些不在本模块）。
 */
import type {
  AugmentsResponse,
  Champion,
  ChampionDetailResponse,
  ChampionsResponse,
  CompDetailResponse,
  CompsResponse,
  Item,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../types';
import { filtersKey, pickRegion, pickTier } from './filters';

/** 缓存条目：后端响应 + 写入时的本地时间戳（ms）。 */
export interface DataCacheEntry<T> {
  response: T;
  fetchedAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** 阵容列表缓存键：comps:{region}|{tier}|{window} */
export function compsCacheKey(filters?: unknown): string {
  return `comps:${filtersKey(filters)}`;
}

/** 阵容详情缓存键：comp-detail:{region}|{tier}|{window}:{deckId} */
export function compDetailCacheKey(filters: unknown, deckId: string): string {
  return `comp-detail:${filtersKey(filters)}:${String(deckId || '')}`;
}

/** 英雄列表缓存键：champions:{region} */
export function championsCacheKey(region?: unknown): string {
  return `champions:${pickRegion(region)}`;
}

/** 英雄详情缓存键：champion-detail:{region}|{tier}:{championKey} */
export function championDetailCacheKey(region: unknown, tier: unknown, championKey: string): string {
  return `champion-detail:${pickRegion(region)}|${pickTier(tier)}:${String(championKey || '')}`;
}

/** 装备统计缓存键：item-stats:{region}|{tier} */
export function itemStatsCacheKey(filters?: unknown): string {
  const region = isRecord(filters) ? filters.region : undefined;
  const tier = isRecord(filters) ? filters.tier : undefined;
  return `item-stats:${pickRegion(region)}|${pickTier(tier)}`;
}

/** 缓存实例接口。 */
export interface DataCache {
  getComps(filters?: unknown): DataCacheEntry<CompsResponse> | null;
  setComps(filters: unknown, response: CompsResponse): DataCacheEntry<CompsResponse>;

  getCompDetail(filters: unknown, deckId: string): DataCacheEntry<CompDetailResponse> | null;
  setCompDetail(filters: unknown, deckId: string, response: CompDetailResponse): DataCacheEntry<CompDetailResponse>;

  getChampions(region?: unknown): DataCacheEntry<ChampionsResponse> | null;
  setChampions(region: unknown, response: ChampionsResponse): DataCacheEntry<ChampionsResponse>;

  getChampionDetail(region: unknown, tier: unknown, championKey: string): DataCacheEntry<ChampionDetailResponse> | null;
  setChampionDetail(
    region: unknown,
    tier: unknown,
    championKey: string,
    response: ChampionDetailResponse,
  ): DataCacheEntry<ChampionDetailResponse>;

  getAugments(): DataCacheEntry<AugmentsResponse> | null;
  setAugments(response: AugmentsResponse): DataCacheEntry<AugmentsResponse>;

  getItemsGuide(): DataCacheEntry<ItemsGuideResponse> | null;
  setItemsGuide(response: ItemsGuideResponse): DataCacheEntry<ItemsGuideResponse>;

  getItemStats(filters?: unknown): DataCacheEntry<ItemStatsResponse> | null;
  setItemStats(filters: unknown, response: ItemStatsResponse): DataCacheEntry<ItemStatsResponse>;

  /** 扫描所有已缓存英雄列表（多 region，按写入顺序）与英雄详情缓存，返回首个命中；无则 null。 */
  lookupChampion(key: string | null | undefined): Champion | null;
  /** 在已缓存装备图鉴的 items 与 components 中按 key 查找装备；无则 null。 */
  lookupItem(key: string | null | undefined): Item | null;
  /** 清空所有 opgg 数据内存缓存（不动收藏 / 筛选 / 对比）。 */
  clearCache(): void;
}

/** 创建一个独立的内存缓存实例（测试用；生产共享单例见 dataCache）。 */
export function createDataCache(): DataCache {
  const comps = new Map<string, DataCacheEntry<CompsResponse>>();
  const compDetails = new Map<string, DataCacheEntry<CompDetailResponse>>();
  const champions = new Map<string, DataCacheEntry<ChampionsResponse>>();
  const championDetails = new Map<string, DataCacheEntry<ChampionDetailResponse>>();
  const itemStats = new Map<string, DataCacheEntry<ItemStatsResponse>>();
  let augments: DataCacheEntry<AugmentsResponse> | null = null;
  let itemsGuide: DataCacheEntry<ItemsGuideResponse> | null = null;

  function put<T>(map: Map<string, DataCacheEntry<T>>, key: string, response: T): DataCacheEntry<T> {
    const entry: DataCacheEntry<T> = { response, fetchedAt: Date.now() };
    map.set(key, entry);
    return entry;
  }

  function lookupChampion(key: string | null | undefined): Champion | null {
    const target = String(key || '');
    if (!target) return null;
    for (const entry of champions.values()) {
      const response = entry ? entry.response : null;
      const list: readonly (Champion | null | undefined)[] =
        response && Array.isArray(response.champions) ? response.champions : [];
      for (const champ of list) {
        if (champ && champ.key === target) return champ;
      }
    }
    for (const entry of championDetails.values()) {
      const response = entry ? entry.response : null;
      const champ = response ? response.champion : null;
      if (champ && champ.key === target) return champ;
    }
    return null;
  }

  function lookupItem(key: string | null | undefined): Item | null {
    const target = String(key || '');
    if (!target) return null;
    const response = itemsGuide ? itemsGuide.response : null;
    if (!response) return null;
    const pools = [response.items, response.components];
    for (const pool of pools) {
      const list: readonly (Item | null | undefined)[] = Array.isArray(pool) ? pool : [];
      for (const item of list) {
        if (item && item.key === target) return item;
      }
    }
    return null;
  }

  return {
    getComps(filters) {
      return comps.get(compsCacheKey(filters)) ?? null;
    },
    setComps(filters, response) {
      return put(comps, compsCacheKey(filters), response);
    },
    getCompDetail(filters, deckId) {
      return compDetails.get(compDetailCacheKey(filters, deckId)) ?? null;
    },
    setCompDetail(filters, deckId, response) {
      return put(compDetails, compDetailCacheKey(filters, deckId), response);
    },
    getChampions(region) {
      return champions.get(championsCacheKey(region)) ?? null;
    },
    setChampions(region, response) {
      return put(champions, championsCacheKey(region), response);
    },
    getChampionDetail(region, tier, championKey) {
      return championDetails.get(championDetailCacheKey(region, tier, championKey)) ?? null;
    },
    setChampionDetail(region, tier, championKey, response) {
      return put(championDetails, championDetailCacheKey(region, tier, championKey), response);
    },
    getAugments() {
      return augments;
    },
    setAugments(response) {
      const entry: DataCacheEntry<AugmentsResponse> = { response, fetchedAt: Date.now() };
      augments = entry;
      return entry;
    },
    getItemsGuide() {
      return itemsGuide;
    },
    setItemsGuide(response) {
      const entry: DataCacheEntry<ItemsGuideResponse> = { response, fetchedAt: Date.now() };
      itemsGuide = entry;
      return entry;
    },
    getItemStats(filters) {
      return itemStats.get(itemStatsCacheKey(filters)) ?? null;
    },
    setItemStats(filters, response) {
      return put(itemStats, itemStatsCacheKey(filters), response);
    },
    lookupChampion,
    lookupItem,
    clearCache() {
      comps.clear();
      compDetails.clear();
      champions.clear();
      championDetails.clear();
      itemStats.clear();
      augments = null;
      itemsGuide = null;
    },
  };
}

/** 全局共享缓存单例（与旧 store 的 opgg 数据缓存对应）。 */
export const dataCache: DataCache = createDataCache();
