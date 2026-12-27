/**
 * 阵容页数据/状态编排：live filters + op.gg 查询（列表 / 详情）+ 收藏 / 对比 +
 * 搜索防抖 + 页面状态上报 + 全局刷新注册。行为对齐旧版 comps 页。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CacheInfo,
  Comp,
  CompDetailResponse,
  CompFilters,
  CompsMeta,
} from '../../types';
import { errorMessage } from '../../api';
import { dataCache } from '../../lib/dataCache';
import { debounce } from '../../lib/debounce';
import type { DebouncedFunction } from '../../lib/debounce';
import { filtersKey } from '../../lib/filters';
import type { PageParams } from '../../shell/nav';
import { MAX_COMPARE, useCompare } from '../../state/compare/CompareProvider';
import { useFavorites } from '../../state/favorites/FavoritesProvider';
import { useFilters } from '../../state/filters/FiltersProvider';
import { useFavoriteActions } from '../../state/hooks/useFavoriteActions';
import { useChampionsQuery, useCompDetailQuery, useCompsQuery } from '../../state/query/opggQueries';
import { useShell } from '../../state/shell/ShellProvider';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useToast } from '../../state/toast/ToastProvider';
import {
  buildDetailStatus,
  buildListStatus,
  compareRejectMessage,
  findComp,
  mergeFilters,
  normalizeComps,
} from './logic';
import type { PageStatusSnapshot } from './logic';

export type CompsView = 'list' | 'detail';

export interface CompsListState {
  loading: boolean;
  error: string | null;
  comps: Comp[];
  meta: CompsMeta | null;
  cache: CacheInfo | null;
}

export interface CompsDetailState {
  comp: Comp | null;
  response: CompDetailResponse | null;
  loading: boolean;
  error: string | null;
}

export interface CompsCompareState {
  count: number;
  max: number;
  inCompare: (id: string) => boolean;
  toggle: (comp: Comp) => void;
  clear: () => void;
  goCompare: () => void;
}

export interface CompsData {
  view: CompsView;
  filters: CompFilters;
  list: CompsListState;
  detail: CompsDetailState;
  searchInput: string;
  searchQuery: string;
  isFavorite: (id: string) => boolean;
  favoriteBusyIds: ReadonlySet<string>;
  toggleFavorite: (comp: Comp) => void;
  compare: CompsCompareState;
  changeFilter: (key: keyof CompFilters, value: string) => void;
  /** 切换历史补丁（version / runId 成对；空串 = 最新补丁）。 */
  changePatch: (version: string, runId: string) => void;
  changeSearch: (value: string) => void;
  /** 立即应用当前搜索词（取消防抖）。 */
  applySearch: () => void;
  clearSearch: () => void;
  /** 纹章开关（客户端过滤）：默认 true 不隐藏；false 时隐藏含纹章装备的阵容。 */
  includeEmblem: boolean;
  setIncludeEmblem: (include: boolean) => void;
  openDetail: (comp: Comp) => void;
  backToList: () => void;
  retryList: () => void;
  retryDetail: () => void;
}

export function useCompsData(): CompsData {
  const { filters, setFilters } = useFilters();
  const { isFavorite, loadFavorites } = useFavorites();
  const { busyIds: favoriteBusyIds, toggleFavorite: runToggleFavorite } = useFavoriteActions();
  const compare = useCompare();
  const { navigate } = useShell();
  const toast = useToast();

  const [view, setView] = useState<CompsView>('list');
  const [detailComp, setDetailComp] = useState<Comp | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeEmblem, setIncludeEmblem] = useState(true);

  // 列表查询（comps 是全局 filters 唯一写入方，读取 live filters）
  const compsQuery = useCompsQuery(filters);
  const { refresh: refreshComps } = compsQuery;
  // 后台静默预热当前区域英雄列表：供 UnitAvatar / DetailUnitCard / BoardCell 的 tooltip 读取技能；
  // 失败不 toast、不参与页面状态与刷新；查询完成后触发重渲染让技能段出现。
  useChampionsQuery(filters.region, { silent: true });
  // 详情查询：仅详情视图启用（列表视图 deckId=null 停用，不请求）
  const deckId = view === 'detail' && detailComp ? detailComp.id : null;
  const detailQuery = useCompDetailQuery(deckId, filters);
  const { refresh: refreshDetail } = detailQuery;

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // 首载收藏列表（旧 mount：loadFavorites + 失败 toast「读取收藏失败：…」3200ms）
  useEffect(() => {
    let cancelled = false;
    loadFavorites().catch((err: unknown) => {
      if (!cancelled && aliveRef.current) {
        toast('读取收藏失败：' + errorMessage(err), 'error', 3200);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadFavorites, toast]);

  // 搜索防抖 140ms（旧 s.applySearch）
  const debouncedSearchRef = useRef<DebouncedFunction<[string]> | null>(null);
  if (debouncedSearchRef.current === null) {
    debouncedSearchRef.current = debounce((value: string) => {
      setSearchQuery(value);
    }, 140);
  }
  useEffect(() => {
    const debounced = debouncedSearchRef.current;
    return () => {
      debounced?.cancel();
    };
  }, []);

  const changeSearch = useCallback((value: string) => {
    setSearchInput(value);
    debouncedSearchRef.current?.(value);
  }, []);

  const clearSearch = useCallback(() => {
    debouncedSearchRef.current?.cancel();
    setSearchInput('');
    setSearchQuery('');
  }, []);

  // 搜索按钮：取消防抖，立即用当前输入更新过滤关键词。
  const applySearch = useCallback(() => {
    debouncedSearchRef.current?.cancel();
    setSearchQuery(searchInput);
  }, [searchInput]);

  // 筛选切换：旧 handleChange = setFilters(patch) + loadComps(force:true)。
  // useCompsQuery 在新 key 命中 dataCache 时只回显缓存不发请求；此时在新 key 生效后 refresh() 强制重拉。
  // 缓存未命中时 hook 自身的自动请求已是实时请求，无需重复请求。
  const forceKeyRef = useRef<string | null>(null);
  const currentKey = filtersKey(filters);
  const applyFilterPatch = useCallback(
    (patch: Partial<CompFilters>) => {
      const next = mergeFilters(filters, patch);
      const cachedNext = dataCache.getComps(next);
      forceKeyRef.current = cachedNext && cachedNext.response ? filtersKey(next) : null;
      setFilters(patch);
    },
    [filters, setFilters],
  );
  const changeFilter = useCallback(
    (key: keyof CompFilters, value: string) => {
      applyFilterPatch({ [key]: value });
    },
    [applyFilterPatch],
  );
  const changePatch = useCallback(
    (version: string, runId: string) => {
      applyFilterPatch({ version, runId });
    },
    [applyFilterPatch],
  );

  useEffect(() => {
    const pending = forceKeyRef.current;
    if (!pending) return;
    forceKeyRef.current = null;
    if (pending !== currentKey) return;
    void refreshComps().catch((err: unknown) => {
      if (aliveRef.current) {
        toast('加载阵容失败：' + errorMessage(err), 'error', 3600);
      }
    });
  }, [currentKey, refreshComps, toast]);

  // 列表派生
  const listData = compsQuery.data;
  const listComps = useMemo(() => normalizeComps(listData?.comps), [listData]);
  const listState = useMemo<CompsListState>(
    () => ({
      loading: compsQuery.loading,
      error: compsQuery.error,
      comps: listComps,
      meta: listData?.meta ?? null,
      cache: listData?.cache ?? null,
    }),
    [compsQuery.loading, compsQuery.error, listComps, listData],
  );

  // 详情派生：快照立即可见；加载中/错误时屏蔽 detail 数据（对齐旧 loadDetail 清空 detailData）
  const detailActive = view === 'detail' && detailComp !== null;
  const detailLoading =
    detailActive &&
    (detailQuery.loading || (detailQuery.data === null && detailQuery.error === null));
  const detailError = detailActive && !detailLoading ? detailQuery.error : null;
  const detailResponse =
    detailActive && !detailLoading && !detailError ? detailQuery.data : null;
  const currentComp = detailActive ? (detailResponse?.comp ?? detailComp) : null;

  const detailState = useMemo<CompsDetailState>(
    () => ({
      comp: currentComp,
      response: detailResponse,
      loading: detailLoading,
      error: detailError,
    }),
    [currentComp, detailResponse, detailLoading, detailError],
  );

  // 状态上报（旧 setStatus 语义：列表取 comps cache/meta；详情取 detail cache/meta，meta 回退列表）
  const status = useMemo<PageStatusSnapshot>(() => {
    if (view === 'detail') {
      return buildDetailStatus({
        loading: detailLoading,
        error: detailError,
        response: detailResponse,
        listMeta: listData?.meta ?? null,
      });
    }
    return buildListStatus({
      loading: compsQuery.loading,
      error: compsQuery.error,
      cache: listData?.cache ?? null,
      meta: listData?.meta ?? null,
    });
  }, [
    view,
    detailLoading,
    detailError,
    detailResponse,
    listData,
    compsQuery.loading,
    compsQuery.error,
  ]);
  usePageStatus(status);

  const openDetail = useCallback(
    (comp: Comp) => {
      if (!comp || !comp.id) return;
      const target = findComp(listComps, comp.id, detailComp, detailResponse?.comp ?? null);
      if (!target) return;
      setDetailComp(target);
      setView('detail');
    },
    [listComps, detailComp, detailResponse],
  );

  const backToList = useCallback(() => {
    setView('list');
    setDetailComp(null);
  }, []);

  const toggleFavorite = useCallback(
    (comp: Comp) => {
      void runToggleFavorite(comp);
    },
    [runToggleFavorite],
  );

  const toggleCompareRaw = compare.toggleCompare;
  const toggleCompare = useCallback(
    (comp: Comp) => {
      const res = toggleCompareRaw(comp);
      if (!res.ok) {
        toast(compareRejectMessage(res.reason), 'warn', 2600);
      }
    },
    [toggleCompareRaw, toast],
  );

  const clearCompareRaw = compare.clearCompare;
  const clearCompare = useCallback(() => {
    clearCompareRaw();
  }, [clearCompareRaw]);

  const goCompare = useCallback(() => {
    const params: PageParams = {};
    // 旧 TFT.navigate('favorites', { view: 'compare' })；共享 PageParams 类型未建模顶层 view（页面内局部 helper）。
    Reflect.set(params, 'view', 'compare');
    navigate('favorites', params);
  }, [navigate]);

  const retryList = useCallback(() => {
    void refreshComps().catch((err: unknown) => {
      if (aliveRef.current) {
        toast('加载阵容失败：' + errorMessage(err), 'error', 3600);
      }
    });
  }, [refreshComps, toast]);

  const retryDetail = useCallback(() => {
    void refreshDetail().catch((err: unknown) => {
      if (aliveRef.current) {
        toast('加载阵容详情失败：' + errorMessage(err), 'error', 3400);
      }
    });
  }, [refreshDetail, toast]);

  // 全局刷新：列表强制刷新 comps；详情强制刷新当前详情（对齐旧 comps.js refresh）
  const handleRefresh = useCallback((): Promise<void> => {
    if (view === 'detail' && detailComp) return refreshDetail();
    return refreshComps();
  }, [view, detailComp, refreshDetail, refreshComps]);
  useRegisterRefresh(handleRefresh);

  const compareState = useMemo<CompsCompareState>(
    () => ({
      count: compare.count,
      max: MAX_COMPARE,
      inCompare: compare.inCompare,
      toggle: toggleCompare,
      clear: clearCompare,
      goCompare,
    }),
    [compare.count, compare.inCompare, toggleCompare, clearCompare, goCompare],
  );

  return useMemo<CompsData>(
    () => ({
      view,
      filters,
      list: listState,
      detail: detailState,
      searchInput,
      searchQuery,
      isFavorite,
      favoriteBusyIds,
      toggleFavorite,
      compare: compareState,
      changeFilter,
      changePatch,
      changeSearch,
      applySearch,
      clearSearch,
      includeEmblem,
      setIncludeEmblem,
      openDetail,
      backToList,
      retryList,
      retryDetail,
    }),
    [
      view,
      filters,
      listState,
      detailState,
      searchInput,
      searchQuery,
      isFavorite,
      favoriteBusyIds,
      toggleFavorite,
      compareState,
      changeFilter,
      changePatch,
      changeSearch,
      applySearch,
      clearSearch,
      includeEmblem,
      openDetail,
      backToList,
      retryList,
      retryDetail,
    ],
  );
}
