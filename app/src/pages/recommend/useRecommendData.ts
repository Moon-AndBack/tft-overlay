/**
 * 搭配推荐页数据层：
 * - 按 tab 门控懒加载（旧 ensureTabData 行为），切 tab 后保留已加载数据
 * - 读取挂载时的筛选快照（useFiltersSnapshot，对齐旧 createState 的 getFilters）
 * - 按当前 tab 合成标题栏状态（usePageStatus）并注册全局刷新（useRegisterRefresh）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CacheInfo,
  Champion,
  ChampionsResponse,
  Comp,
  CompsResponse,
  ItemsGuideResponse,
  StatusMeta,
} from '../../types';
import { champions as apiChampions, comps as apiComps, itemsGuide as apiItemsGuide } from '../../api';
import { errorMessage } from '../../api/errors';
import { asArray } from '../../lib/format';
import { championsCacheKey, compsCacheKey, dataCache } from '../../lib/dataCache';
import type { StatusInput } from '../../lib/statusModel';
import { useFiltersSnapshot } from '../../state/filters/FiltersProvider';
import { useOpggQuery } from '../../state/query/useOpggQuery';
import type { OpggQueryResult, QueryCacheAdapter, QueryErrorToast } from '../../state/query/useOpggQuery';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useToast } from '../../state/toast/ToastProvider';
import { indexItemUsages, normalizeItemsGuide } from './craftLogic';
import type { ItemUsage, NormalizedItemsGuide } from './craftLogic';

export type RecommendTab = 'craft' | 'match';

export function isRecommendTab(value: unknown): value is RecommendTab {
  return value === 'craft' || value === 'match';
}

const ITEMS_GUIDE_CACHE_KEY = 'items-guide';
const ITEMS_ERROR_PREFIX = '加载装备图鉴失败：';
const COMPS_ERROR_PREFIX = '加载阵容列表失败：';
const CHAMPS_ERROR_PREFIX = '加载英雄列表失败：';
const ERROR_TOAST_MS = 3400;

const ITEMS_ERROR_TOAST: QueryErrorToast = { prefix: ITEMS_ERROR_PREFIX, duration: ERROR_TOAST_MS };
const COMPS_ERROR_TOAST: QueryErrorToast = { prefix: COMPS_ERROR_PREFIX, duration: ERROR_TOAST_MS };
const CHAMPS_ERROR_TOAST: QueryErrorToast = { prefix: CHAMPS_ERROR_PREFIX, duration: ERROR_TOAST_MS };

const ITEMS_CACHE: QueryCacheAdapter<ItemsGuideResponse> = {
  get: () => dataCache.getItemsGuide()?.response ?? null,
  set: (response) => {
    dataCache.setItemsGuide(response);
  },
};

const STATUS_LOADING: StatusInput = {
  loading: true,
  error: null,
  cache: null,
  meta: null,
  local: false,
  label: '',
};

function fetchItemsGuide(): Promise<ItemsGuideResponse> {
  return apiItemsGuide();
}

function okStatus(resp: { cache?: CacheInfo | null; meta?: StatusMeta | null } | null | undefined): StatusInput {
  return {
    loading: false,
    error: null,
    cache: resp?.cache ?? null,
    meta: resp?.meta ?? null,
    local: false,
    label: '',
  };
}

function failStatus(message: string): StatusInput {
  return { loading: false, error: message, cache: null, meta: null, local: false, label: '' };
}

interface DataNeeds {
  items: boolean;
  comps: boolean;
  champs: boolean;
}

function needsFor(tab: RecommendTab): DataNeeds {
  return {
    items: tab === 'craft',
    comps: tab === 'craft' || tab === 'match',
    champs: tab === 'match',
  };
}

function mergeNeeds(prev: DataNeeds, next: DataNeeds): DataNeeds {
  const merged: DataNeeds = {
    items: prev.items || next.items,
    comps: prev.comps || next.comps,
    champs: prev.champs || next.champs,
  };
  if (merged.items === prev.items && merged.comps === prev.comps && merged.champs === prev.champs) {
    return prev;
  }
  return merged;
}

function queryLoading<T>(enabled: boolean, query: OpggQueryResult<T>): boolean {
  return enabled && (query.loading || (query.data === null && query.error === null));
}

export interface RecommendDataOptions {
  tab: RecommendTab;
}

export interface RecommendDataResult {
  filters: { region: string; tier: string; window: string };
  items: NormalizedItemsGuide;
  itemsLoading: boolean;
  itemsError: string | null;
  itemsLoaded: boolean;
  comps: Comp[];
  itemUsageIndex: Map<string, ItemUsage[]>;
  compsLoading: boolean;
  compsError: string | null;
  compsLoaded: boolean;
  champs: Champion[];
  champsLoading: boolean;
  champsError: string | null;
  retryCraft: () => Promise<void>;
  retryChamps: () => Promise<void>;
  retryComps: () => Promise<void>;
  retryMatch: () => Promise<void>;
  refreshCurrent: () => Promise<void>;
}

interface RetryTask {
  run: () => Promise<void>;
  prefix: string;
}

export function useRecommendData(options: RecommendDataOptions): RecommendDataResult {
  const { tab } = options;
  const filters = useFiltersSnapshot();
  const toast = useToast();

  const [stickyNeeds, setStickyNeeds] = useState<DataNeeds>(() => needsFor(tab));
  const effective = needsFor(tab);
  const itemsEnabled = stickyNeeds.items || effective.items;
  const compsEnabled = stickyNeeds.comps || effective.comps;
  const champsEnabled = stickyNeeds.champs || effective.champs;

  useEffect(() => {
    setStickyNeeds((prev) => mergeNeeds(prev, needsFor(tab)));
  }, [tab]);

  const compsCache = useMemo<QueryCacheAdapter<CompsResponse>>(
    () => ({
      get: () => dataCache.getComps(filters)?.response ?? null,
      set: (response) => {
        dataCache.setComps(filters, response);
      },
    }),
    [filters],
  );
  const compsFetcher = useCallback(() => apiComps(filters), [filters]);

  const champsCache = useMemo<QueryCacheAdapter<ChampionsResponse>>(
    () => ({
      get: () => dataCache.getChampions(filters.region)?.response ?? null,
      set: (response) => {
        dataCache.setChampions(filters.region, response);
      },
    }),
    [filters.region],
  );
  const champsFetcher = useCallback(() => apiChampions({ region: filters.region }), [filters.region]);

  const itemsQuery = useOpggQuery<ItemsGuideResponse>({
    cacheKey: itemsEnabled ? ITEMS_GUIDE_CACHE_KEY : null,
    cache: ITEMS_CACHE,
    fetcher: fetchItemsGuide,
    errorToast: ITEMS_ERROR_TOAST,
  });
  const compsQuery = useOpggQuery<CompsResponse>({
    cacheKey: compsEnabled ? compsCacheKey(filters) : null,
    cache: compsCache,
    fetcher: compsFetcher,
    errorToast: COMPS_ERROR_TOAST,
  });
  const champsQuery = useOpggQuery<ChampionsResponse>({
    cacheKey: champsEnabled ? championsCacheKey(filters.region) : null,
    cache: champsCache,
    fetcher: champsFetcher,
    errorToast: CHAMPS_ERROR_TOAST,
  });

  const items = useMemo(() => normalizeItemsGuide(itemsQuery.data), [itemsQuery.data]);
  const comps = useMemo<Comp[]>(
    () => (compsQuery.data ? asArray<Comp>(compsQuery.data.comps) : []),
    [compsQuery.data],
  );
  const itemUsageIndex = useMemo(() => indexItemUsages(comps), [comps]);
  const champs = useMemo<Champion[]>(
    () => (champsQuery.data ? asArray<Champion>(champsQuery.data.champions) : []),
    [champsQuery.data],
  );

  const itemsLoading = queryLoading(itemsEnabled, itemsQuery);
  const itemsError = itemsEnabled ? itemsQuery.error : null;
  const itemsLoaded = itemsEnabled && itemsQuery.data !== null;
  const compsLoading = queryLoading(compsEnabled, compsQuery);
  const compsError = compsEnabled ? compsQuery.error : null;
  const compsLoaded = compsEnabled && compsQuery.data !== null;
  const champsLoading = queryLoading(champsEnabled, champsQuery);
  const champsError = champsEnabled ? champsQuery.error : null;

  const status = useMemo<StatusInput>(() => {
    if (tab === 'craft') {
      if (itemsLoading || compsLoading) return STATUS_LOADING;
      if (itemsError || compsError) return failStatus(itemsError || compsError || '');
      return okStatus(compsQuery.data || itemsQuery.data || null);
    }
    if (champsLoading || compsLoading) return STATUS_LOADING;
    if (champsError || compsError) return failStatus(champsError || compsError || '');
    return okStatus(compsQuery.data || champsQuery.data || null);
  }, [
    tab,
    itemsLoading,
    compsLoading,
    itemsError,
    compsError,
    champsLoading,
    champsError,
    itemsQuery.data,
    compsQuery.data,
    champsQuery.data,
  ]);
  usePageStatus(status);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshItems = itemsQuery.refresh;
  const refreshComps = compsQuery.refresh;
  const refreshChamps = champsQuery.refresh;

  const runRetry = useCallback(
    async (tasks: RetryTask[]): Promise<void> => {
      await Promise.all(
        tasks.map(async (task) => {
          try {
            await task.run();
          } catch (err) {
            if (mountedRef.current) toast(task.prefix + errorMessage(err), 'error', ERROR_TOAST_MS);
          }
        }),
      );
    },
    [toast],
  );

  const retryCraft = useCallback(
    () =>
      runRetry([
        { run: refreshItems, prefix: ITEMS_ERROR_PREFIX },
        { run: refreshComps, prefix: COMPS_ERROR_PREFIX },
      ]),
    [runRetry, refreshItems, refreshComps],
  );
  const retryChamps = useCallback(
    () => runRetry([{ run: refreshChamps, prefix: CHAMPS_ERROR_PREFIX }]),
    [runRetry, refreshChamps],
  );
  const retryComps = useCallback(
    () => runRetry([{ run: refreshComps, prefix: COMPS_ERROR_PREFIX }]),
    [runRetry, refreshComps],
  );
  const retryMatch = useCallback(
    () =>
      runRetry([
        { run: refreshChamps, prefix: CHAMPS_ERROR_PREFIX },
        { run: refreshComps, prefix: COMPS_ERROR_PREFIX },
      ]),
    [runRetry, refreshChamps, refreshComps],
  );

  const refreshCurrent = useCallback((): Promise<void> => {
    const jobs: Promise<void>[] = [];
    if (tab === 'craft') {
      jobs.push(refreshItems(), refreshComps());
    } else {
      jobs.push(refreshChamps(), refreshComps());
    }
    return Promise.all(jobs).then(() => undefined);
  }, [tab, refreshItems, refreshComps, refreshChamps]);
  useRegisterRefresh(refreshCurrent);

  return {
    filters,
    items,
    itemsLoading,
    itemsError,
    itemsLoaded,
    comps,
    itemUsageIndex,
    compsLoading,
    compsError,
    compsLoaded,
    champs,
    champsLoading,
    champsError,
    retryCraft,
    retryChamps,
    retryComps,
    retryMatch,
    refreshCurrent,
  };
}
