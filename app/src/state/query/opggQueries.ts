/**
 * op.gg 查询薄包装：固定缓存键 / dataCache 适配 / API fetcher / 错误 toast 前缀（对齐旧页面文案）。
 */
import { useCallback, useMemo } from 'react';
import type {
  AugmentsResponse,
  ChampionDetailResponse,
  ChampionsResponse,
  CompDetailResponse,
  CompFilters,
  CompsResponse,
  ItemsGuideResponse,
  ItemStatsResponse,
} from '../../types';
import {
  augments as apiAugments,
  championDetail as apiChampionDetail,
  champions as apiChampions,
  compDetail as apiCompDetail,
  comps as apiComps,
  itemStats as apiItemStats,
  itemsGuide as apiItemsGuide,
  readCache,
} from '../../api';
import {
  championDetailCacheKey,
  championsCacheKey,
  compDetailCacheKey,
  compsCacheKey,
  dataCache,
  itemStatsCacheKey,
} from '../../lib/dataCache';
import { pickRegion, pickTier, resolveFilters } from '../../lib/filters';
import { useOpggQuery } from './useOpggQuery';
import type { OpggQueryResult, QueryCacheAdapter, QueryErrorToast } from './useOpggQuery';

const COMPS_ERROR_TOAST: QueryErrorToast = { prefix: '加载阵容失败：', duration: 3600 };
const COMP_DETAIL_ERROR_TOAST: QueryErrorToast = { prefix: '加载阵容详情失败：', duration: 3400 };
const CHAMPIONS_ERROR_TOAST: QueryErrorToast = { prefix: '加载英雄失败：', duration: 3600 };
const CHAMPION_DETAIL_ERROR_TOAST: QueryErrorToast = { prefix: '加载英雄详情失败：', duration: 3400 };
const AUGMENTS_ERROR_TOAST: QueryErrorToast = { prefix: '加载强化符文失败：', duration: 3600 };
const ITEMS_GUIDE_ERROR_TOAST: QueryErrorToast = { prefix: '加载装备图鉴失败：', duration: 3600 };
const ITEM_STATS_ERROR_TOAST: QueryErrorToast = { prefix: '加载装备排行失败：', duration: 3600 };

const AUGMENTS_CACHE_KEY = 'augments';
const ITEMS_GUIDE_CACHE_KEY = 'items-guide';

const AUGMENTS_CACHE: QueryCacheAdapter<AugmentsResponse> = {
  get: () => dataCache.getAugments()?.response ?? null,
  set: (response) => {
    dataCache.setAugments(response);
  },
  getFetchedAt: () => dataCache.getAugments()?.fetchedAt ?? null,
  load: () => readCache('augments'),
};

const ITEMS_GUIDE_CACHE: QueryCacheAdapter<ItemsGuideResponse> = {
  get: () => dataCache.getItemsGuide()?.response ?? null,
  set: (response) => {
    dataCache.setItemsGuide(response);
  },
  getFetchedAt: () => dataCache.getItemsGuide()?.fetchedAt ?? null,
  load: () => readCache('itemsGuide'),
};

const fetchAugments = (): Promise<AugmentsResponse> => apiAugments();
const fetchItemsGuide = (): Promise<ItemsGuideResponse> => apiItemsGuide();

export function useCompsQuery(filters: CompFilters): OpggQueryResult<CompsResponse> {
  const f = resolveFilters(filters);
  const version = f.version ?? '';
  const runId = f.runId ?? '';
  const cache = useMemo<QueryCacheAdapter<CompsResponse>>(
    () => ({
      get: () => dataCache.getComps(f)?.response ?? null,
      set: (response) => {
        dataCache.setComps(f, response);
      },
      getFetchedAt: () => dataCache.getComps(f)?.fetchedAt ?? null,
      // 磁盘缓存接口不带补丁参数：历史补丁查询不读盘，避免误展示最新补丁的缓存。
      ...(version || runId
        ? {}
        : { load: () => readCache('comps', { region: f.region, tier: f.tier, window: f.window }) }),
    }),
    [f.region, f.tier, f.window, version, runId],
  );
  const fetcher = useCallback(
    () =>
      apiComps({
        region: f.region,
        tier: f.tier,
        window: f.window,
        ...(version ? { version } : {}),
        ...(runId ? { runId } : {}),
      }),
    [f.region, f.tier, f.window, version, runId],
  );
  return useOpggQuery<CompsResponse>({
    cacheKey: compsCacheKey(f),
    cache,
    fetcher,
    errorToast: COMPS_ERROR_TOAST,
  });
}

export function useCompDetailQuery(
  deckId: string | null | undefined,
  filters: CompFilters,
): OpggQueryResult<CompDetailResponse> {
  const f = resolveFilters(filters);
  const id = typeof deckId === 'string' ? deckId.trim() : '';
  const cache = useMemo<QueryCacheAdapter<CompDetailResponse>>(
    () => ({
      get: () => dataCache.getCompDetail(f, id)?.response ?? null,
      set: (response) => {
        dataCache.setCompDetail(f, id, response);
      },
      getFetchedAt: () => dataCache.getCompDetail(f, id)?.fetchedAt ?? null,
      load: () =>
        readCache('compDetail', { id, region: f.region, tier: f.tier, window: f.window }),
    }),
    [f.region, f.tier, f.window, id],
  );
  const fetcher = useCallback(
    () =>
      id
        ? apiCompDetail(id, { region: f.region, tier: f.tier, window: f.window })
        : Promise.reject(new Error('缺少必填参数 deckId')),
    [id, f.region, f.tier, f.window],
  );
  return useOpggQuery<CompDetailResponse>({
    cacheKey: id ? compDetailCacheKey(f, id) : null,
    cache,
    fetcher,
    errorToast: COMP_DETAIL_ERROR_TOAST,
  });
}

export interface ChampionsQueryOptions {
  /** 静默模式：失败不弹 toast（用于阵容/收藏页后台预热英雄列表以展示技能 tooltip）。 */
  silent?: boolean;
}

export function useChampionsQuery(
  region?: string | null,
  options?: ChampionsQueryOptions,
): OpggQueryResult<ChampionsResponse> {
  const regionKey = pickRegion(region);
  const silent = options?.silent === true;
  const cache = useMemo<QueryCacheAdapter<ChampionsResponse>>(
    () => ({
      get: () => dataCache.getChampions(regionKey)?.response ?? null,
      set: (response) => {
        dataCache.setChampions(regionKey, response);
      },
      getFetchedAt: () => dataCache.getChampions(regionKey)?.fetchedAt ?? null,
      load: () => readCache('champions', { region: regionKey }),
    }),
    [regionKey],
  );
  const fetcher = useCallback(() => apiChampions({ region: regionKey }), [regionKey]);
  return useOpggQuery<ChampionsResponse>({
    cacheKey: championsCacheKey(regionKey),
    cache,
    fetcher,
    errorToast: silent ? null : CHAMPIONS_ERROR_TOAST,
  });
}

export function useChampionDetailQuery(
  championKey: string | null | undefined,
  region?: string | null,
  tier?: string | null,
): OpggQueryResult<ChampionDetailResponse> {
  const regionKey = pickRegion(region);
  const tierKey = pickTier(tier);
  const key = typeof championKey === 'string' ? championKey.trim() : '';
  const cache = useMemo<QueryCacheAdapter<ChampionDetailResponse>>(
    () => ({
      get: () => dataCache.getChampionDetail(regionKey, tierKey, key)?.response ?? null,
      set: (response) => {
        dataCache.setChampionDetail(regionKey, tierKey, key, response);
      },
      getFetchedAt: () => dataCache.getChampionDetail(regionKey, tierKey, key)?.fetchedAt ?? null,
      load: () => readCache('championDetail', { id: key, region: regionKey, tier: tierKey }),
    }),
    [regionKey, tierKey, key],
  );
  const fetcher = useCallback(
    () =>
      key
        ? apiChampionDetail(key, { region: regionKey, tier: tierKey })
        : Promise.reject(new Error('缺少必填参数 championKey')),
    [key, regionKey, tierKey],
  );
  return useOpggQuery<ChampionDetailResponse>({
    cacheKey: key ? championDetailCacheKey(regionKey, tierKey, key) : null,
    cache,
    fetcher,
    errorToast: CHAMPION_DETAIL_ERROR_TOAST,
  });
}

export function useAugmentsQuery(): OpggQueryResult<AugmentsResponse> {
  return useOpggQuery<AugmentsResponse>({
    cacheKey: AUGMENTS_CACHE_KEY,
    cache: AUGMENTS_CACHE,
    fetcher: fetchAugments,
    errorToast: AUGMENTS_ERROR_TOAST,
  });
}

export function useItemsGuideQuery(): OpggQueryResult<ItemsGuideResponse> {
  return useOpggQuery<ItemsGuideResponse>({
    cacheKey: ITEMS_GUIDE_CACHE_KEY,
    cache: ITEMS_GUIDE_CACHE,
    fetcher: fetchItemsGuide,
    errorToast: ITEMS_GUIDE_ERROR_TOAST,
  });
}

/**
 * 装备统计排行查询；`enabled=false` 时停用（不预取/不请求，refresh 直接 resolve），
 * 用于装备页图鉴模式避免无谓预取，切到排行模式后再启用。
 */
export function useItemStatsQuery(
  filters: CompFilters,
  enabled = true,
): OpggQueryResult<ItemStatsResponse> {
  const f = resolveFilters(filters);
  const cache = useMemo<QueryCacheAdapter<ItemStatsResponse>>(
    () => ({
      get: () => dataCache.getItemStats(f)?.response ?? null,
      set: (response) => {
        dataCache.setItemStats(f, response);
      },
      getFetchedAt: () => dataCache.getItemStats(f)?.fetchedAt ?? null,
      load: () => readCache('itemStats', { region: f.region, tier: f.tier }),
    }),
    [f.region, f.tier],
  );
  const fetcher = useCallback(
    () => apiItemStats({ region: f.region, tier: f.tier }),
    [f.region, f.tier],
  );
  return useOpggQuery<ItemStatsResponse>({
    cacheKey: enabled ? itemStatsCacheKey(f) : null,
    cache,
    fetcher,
    errorToast: ITEM_STATS_ERROR_TOAST,
  });
}

/** 英雄详情「适配阵容」：与阵容列表共用 comps 缓存，不弹加载失败 toast（旧 loadFitComps 静默）。 */
export function useFitCompsQuery(
  championKey: string | null | undefined,
  filters: CompFilters,
): OpggQueryResult<CompsResponse> {
  const f = resolveFilters(filters);
  const version = f.version ?? '';
  const runId = f.runId ?? '';
  const key = typeof championKey === 'string' ? championKey.trim() : '';
  const cache = useMemo<QueryCacheAdapter<CompsResponse>>(
    () => ({
      get: () => dataCache.getComps(f)?.response ?? null,
      set: (response) => {
        dataCache.setComps(f, response);
      },
      getFetchedAt: () => dataCache.getComps(f)?.fetchedAt ?? null,
      // 与 useCompsQuery 一致：磁盘缓存接口不带补丁参数，历史补丁查询不读盘。
      ...(version || runId
        ? {}
        : { load: () => readCache('comps', { region: f.region, tier: f.tier, window: f.window }) }),
    }),
    [f.region, f.tier, f.window, version, runId],
  );
  const fetcher = useCallback(
    () =>
      apiComps({
        region: f.region,
        tier: f.tier,
        window: f.window,
        ...(version ? { version } : {}),
        ...(runId ? { runId } : {}),
      }),
    [f.region, f.tier, f.window, version, runId],
  );
  return useOpggQuery<CompsResponse>({
    cacheKey: key ? compsCacheKey(f) : null,
    cache,
    fetcher,
    errorToast: null,
  });
}
