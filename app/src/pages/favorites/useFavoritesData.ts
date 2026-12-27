/**
 * 收藏 / 对比页数据编排（对齐旧版 favorites 页的状态与异步行为）：
 * - 收藏加载：首次挂载若未加载则 loadFavorites；失败 toast「读取收藏失败：…」；列表/对比刷新强制重拉
 * - 对比选择：首次进入对比篮优先 → 候选前 3；后续失效过滤/截断；点选超 3 toast；不写回对比篮
 * - 收藏详情：先展示收藏快照；用挂载时的筛选快照经 dataCache 命中或请求 compDetail 补站位；
 *   详情失败仅回传站位错误且不 toast、状态保持本地收藏；刷新详情强制绕过缓存
 * - 我的创建：独立加载 simulator_plans，按当前分区刷新
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Comp, CompDetailResponse, FavoriteEntry, Positioning, SimulatorPlanRecord } from '../../types';
import { compDetail } from '../../api';
import { errorMessage } from '../../api/errors';
import { compDetailCacheKey, dataCache } from '../../lib/dataCache';
import { MAX_COMPARE, useCompare } from '../../state/compare/CompareProvider';
import { useFavorites } from '../../state/favorites/FavoritesProvider';
import { useFiltersSnapshot } from '../../state/filters/FiltersProvider';
import { useFavoriteActions } from '../../state/hooks/useFavoriteActions';
import { useChampionsQuery } from '../../state/query/opggQueries';
import { useOpggQuery } from '../../state/query/useOpggQuery';
import type { OpggQueryResult, QueryCacheAdapter } from '../../state/query/useOpggQuery';
import { useToast } from '../../state/toast/ToastProvider';
import {
  MAX_COMPARE_PICK,
  getCompareCandidates,
  resolveCompareSelection,
  toggleComparePick as togglePickLogic,
} from './compareLogic';
import type { CompareCandidate } from './compareLogic';
import { useMyPlans } from './useMyPlans';

export type FavoritesView = 'list' | 'compare' | 'detail' | 'planEdit';
export type FavoritesSection = 'bigData' | 'myPlans';
export interface FavoritesCompImport {
  comp: unknown;
  positioning?: unknown;
  name?: string;
}

export interface FavoritesInitial {
  section?: FavoritesSection;
  view?: FavoritesView;
  planId?: string | null;
  compImport?: FavoritesCompImport | null;
}

export interface FavoritesData {
  view: FavoritesView;
  section: FavoritesSection;
  entries: readonly FavoriteEntry[];
  loading: boolean;
  error: string | null;
  busyIds: ReadonlySet<string>;
  /** 英雄列表缓存写入时间戳：英雄静默预热完成后变化，作为列表 memo 依赖刷新技能 tooltip。 */
  championCacheStamp: number;
  candidates: readonly CompareCandidate[];
  compareSelection: readonly string[];
  detailComp: Comp | null;
  detailPositioning: Positioning | null;
  detailLoading: boolean;
  detailError: string | null;
  detailData: CompDetailResponse | null;
  isDetailFavorite: boolean;
  isDetailInCompare: boolean;
  compareFull: boolean;
  favoritePending: boolean;
  plans: readonly SimulatorPlanRecord[];
  plansLoading: boolean;
  plansError: string | null;
  plansBusyIds: ReadonlySet<string>;
  editingPlanId: string | null;
  compImport: FavoritesCompImport | null;
  switchSection: (section: FavoritesSection) => void;
  switchView: (view: 'list' | 'compare') => boolean;
  reloadFavorites: (options?: { force?: boolean }) => Promise<void>;
  reloadPlans: () => Promise<void>;
  openDetail: (entry: FavoriteEntry) => boolean;
  openPlanCreate: () => void;
  openPlanEdit: (planId: string) => void;
  backToList: () => void;
  toggleComparePick: (id: string) => void;
  toggleFavorite: (comp: Comp) => void;
  removeFavorite: (id: string) => void;
  deletePlan: (id: string) => void;
  toggleCompare: (comp: Comp) => void;
  retryDetail: () => void;
  refresh: () => Promise<void>;
}

function readCompId(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const id: unknown = Reflect.get(value, 'id');
  return typeof id === 'string' && id ? id : '';
}

export function useFavoritesData(initial: FavoritesInitial = {}): FavoritesData {
  const favorites = useFavorites();
  const compare = useCompare();
  const toast = useToast();
  const filters = useFiltersSnapshot();
  const myPlans = useMyPlans();
  // 后台静默预热英雄列表（快照 filters.region）：供收藏卡头像 / 详情单位 / 棋盘格 tooltip 读取技能；
  // 失败不 toast，不影响页面其它功能；查询完成后触发重渲染让技能段出现。
  const championPrefetch = useChampionsQuery(filters.region, { silent: true });
  const {
    busyIds,
    toggleFavorite: runToggleFavorite,
    removeFavorite: runRemoveFavorite,
  } = useFavoriteActions();

  const initialSection: FavoritesSection = initial.section === 'myPlans' ? 'myPlans' : 'bigData';
  const initialView: FavoritesView =
    initial.view === 'compare' || initial.view === 'detail' || initial.view === 'planEdit' || initial.view === 'list'
      ? initial.view
      : 'list';
  const initialPlanId = typeof initial.planId === 'string' && initial.planId.trim() ? initial.planId.trim() : null;
  const initialCompImport = initial.compImport && initial.compImport.comp ? initial.compImport : null;

  const [section, setSection] = useState<FavoritesSection>(initialSection);
  const [view, setView] = useState<FavoritesView>(initialView);
  const [detailEntry, setDetailEntry] = useState<FavoriteEntry | null>(null);
  const [compareSelection, setCompareSelection] = useState<string[] | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(initialView === 'planEdit' ? initialPlanId : null);
  const [compImport, setCompImport] = useState<FavoritesCompImport | null>(initialView === 'planEdit' ? initialCompImport : null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFavorites = favorites.loadFavorites;
  const loading = favorites.loading || (!favorites.loaded && !favorites.error);
  const error = favorites.error;

  const reloadFavorites = useCallback(
    async (options?: { force?: boolean }): Promise<void> => {
      try {
        await loadFavorites(options);
      } catch (err) {
        if (mountedRef.current) {
          toast('读取收藏失败：' + errorMessage(err), 'error', 3400);
        }
      }
    },
    [loadFavorites, toast],
  );

  const mountHandledRef = useRef(false);
  useEffect(() => {
    if (mountHandledRef.current) return;
    mountHandledRef.current = true;
    if (!favorites.loaded) void reloadFavorites({ force: false });
  }, [favorites.loaded, reloadFavorites]);

  const reloadPlans = useCallback(async (): Promise<void> => {
    await myPlans.reloadPlans();
  }, [myPlans.reloadPlans]);

  /* ------------------------------ 对比候选与选择 ------------------------------ */

  const candidates = useMemo(
    () => getCompareCandidates(favorites.entries, compare.list),
    [favorites.entries, compare.list],
  );
  const effectiveSelection = useMemo(
    () => resolveCompareSelection(compareSelection, candidates, compare.ids),
    [compareSelection, candidates, compare.ids],
  );

  // 进入/停留在对比视图且收藏就绪时：首次固定默认选择；随后把失效项过滤/截断写回（对齐旧 ensureCompareSelection）。
  useEffect(() => {
    if (view !== 'compare' || loading || error) return;
    if (compareSelection === null) {
      setCompareSelection(resolveCompareSelection(null, candidates, compare.ids));
      return;
    }
    const resolved = resolveCompareSelection(compareSelection, candidates, compare.ids);
    const same =
      resolved.length === compareSelection.length &&
      resolved.every((id, index) => id === compareSelection[index]);
    if (!same) setCompareSelection(resolved);
  }, [view, loading, error, compareSelection, candidates, compare.ids]);

  const toggleComparePick = useCallback(
    (id: string): void => {
      const base = resolveCompareSelection(compareSelection, candidates, compare.ids);
      const result = togglePickLogic(base, id, MAX_COMPARE_PICK);
      if (result.rejectedFull) {
        toast('最多选择 3 个阵容进行对比', 'warn', 2400);
        return;
      }
      setCompareSelection(result.selection);
    },
    [compareSelection, candidates, compare.ids, toast],
  );

  /* ------------------------------ 视图切换与详情入口 ------------------------------ */

  const switchSection = useCallback(
    (target: FavoritesSection): void => {
      setSection(target);
      setEditingPlanId(null);
      setCompImport(null);
      if (target === 'bigData') {
        setView('list');
        setDetailEntry(null);
      } else {
        setView('list');
        setDetailEntry(null);
        if (!myPlans.loaded && !myPlans.loading) void myPlans.reloadPlans();
      }
    },
    [myPlans],
  );

  const switchView = useCallback(
    (target: 'list' | 'compare'): boolean => {
      if (target !== 'list' && target !== 'compare') return false;
      if (section !== 'bigData') setSection('bigData');
      if (view === target && section === 'bigData') return false;
      setView(target);
      setDetailEntry(null);
      setEditingPlanId(null);
      setCompImport(null);
      if (target === 'compare' && !favorites.loaded && !favorites.loading) {
        void reloadFavorites({ force: false });
      }
      return true;
    },
    [view, section, favorites.loaded, favorites.loading, reloadFavorites],
  );

  const openDetail = useCallback(
    (entry: FavoriteEntry): boolean => {
      const id = entry ? readCompId(entry.comp) : '';
      if (!id) {
        toast('未找到该收藏', 'warn', 2400);
        return false;
      }
      const live = favorites.entries.find((item) => item && item.comp && item.comp.id === id) ?? null;
      if (!live || !live.comp) {
        toast('未找到该收藏', 'warn', 2400);
        return false;
      }
      setSection('bigData');
      setDetailEntry(live);
      setEditingPlanId(null);
      setCompImport(null);
      setView('detail');
      return true;
    },
    [favorites.entries, toast],
  );

  const openPlanCreate = useCallback((): void => {
    setSection('myPlans');
    setDetailEntry(null);
    setEditingPlanId(null);
    setCompImport(null);
    setView('planEdit');
  }, []);

  const openPlanEdit = useCallback((planId: string): void => {
    const id = typeof planId === 'string' ? planId.trim() : '';
    if (!id) return;
    setSection('myPlans');
    setDetailEntry(null);
    setEditingPlanId(id);
    setCompImport(null);
    setView('planEdit');
  }, []);

  const backToList = useCallback((): void => {
    if (view === 'planEdit') {
      setSection('myPlans');
      setView('list');
      setEditingPlanId(null);
      setCompImport(null);
      void myPlans.reloadPlans();
      return;
    }
    setView('list');
    setDetailEntry(null);
  }, [view, myPlans]);

  /* ------------------------------ 收藏详情补全（站位） ------------------------------ */

  const detailId = detailEntry ? readCompId(detailEntry.comp) : '';

  const detailCache = useMemo<QueryCacheAdapter<CompDetailResponse>>(
    () => ({
      get: () => (detailId ? (dataCache.getCompDetail(filters, detailId)?.response ?? null) : null),
      set: (response) => {
        if (detailId) dataCache.setCompDetail(filters, detailId, response);
      },
    }),
    [filters, detailId],
  );

  const fetchDetail = useCallback((): Promise<CompDetailResponse> => {
    if (!detailId) return Promise.reject(new Error('缺少必填参数 deckId'));
    return compDetail(detailId, { region: filters.region, tier: filters.tier, window: filters.window });
  }, [filters, detailId]);

  const detailQuery: OpggQueryResult<CompDetailResponse> = useOpggQuery<CompDetailResponse>({
    cacheKey: view === 'detail' && detailId ? compDetailCacheKey(filters, detailId) : null,
    cache: detailCache,
    fetcher: fetchDetail,
    errorToast: null,
  });

  const detailData = view === 'detail' ? detailQuery.data : null;
  const detailError = view === 'detail' ? detailQuery.error : null;
  const detailLoading =
    view === 'detail' && detailId !== '' && (detailQuery.loading || (!detailQuery.data && !detailQuery.error));
  const detailPositioning: Positioning | null =
    view === 'detail' && !detailLoading && detailData && detailData.positioning && typeof detailData.positioning === 'object'
      ? detailData.positioning
      : null;

  const detailComp = useMemo<Comp | null>(() => {
    if (view !== 'detail' || !detailEntry) return null;
    if (detailData && detailData.comp && typeof detailData.comp === 'object') return detailData.comp;
    const id = readCompId(detailEntry.comp);
    const live = id ? favorites.entries.find((item) => item && item.comp && item.comp.id === id) : undefined;
    const entry = live ?? detailEntry;
    return entry && entry.comp && typeof entry.comp === 'object' ? entry.comp : null;
  }, [view, detailEntry, detailData, favorites.entries]);

  const detailCompId = detailComp ? readCompId(detailComp) : '';
  const isDetailFavorite = detailCompId
    ? favorites.entries.some((item) => item && item.comp && item.comp.id === detailCompId)
    : false;
  const isDetailInCompare = detailCompId ? compare.inCompare(detailCompId) : false;
  const compareFull = compare.count >= MAX_COMPARE;
  const favoritePending = detailCompId !== '' && busyIds.has(detailCompId);

  const retryDetail = useCallback((): void => {
    void detailQuery.refresh().catch(() => {
      /* 错误仅展示在站位区 */
    });
  }, [detailQuery]);

  /* ------------------------------ 操作 ------------------------------ */

  const toggleFavorite = useCallback(
    (comp: Comp): void => {
      void runToggleFavorite(comp);
    },
    [runToggleFavorite],
  );

  const removeFavorite = useCallback(
    (id: string): void => {
      void runRemoveFavorite(id);
    },
    [runRemoveFavorite],
  );

  const deletePlan = useCallback(
    (id: string): void => {
      void myPlans.deletePlan(id);
    },
    [myPlans],
  );

  const toggleCompare = useCallback(
    (comp: Comp): void => {
      const res = compare.toggleCompare(comp);
      if (!res.ok) {
        toast(
          res.reason === 'full' ? '对比篮最多 3 个阵容，请先移出部分阵容' : '无法加入对比篮',
          'warn',
          2600,
        );
      }
    },
    [compare, toast],
  );

  const refresh = useCallback((): Promise<void> => {
    if (section === 'myPlans') return reloadPlans();
    if (view === 'detail' && detailEntry && readCompId(detailEntry.comp)) {
      return detailQuery.refresh().catch(() => {
        /* 详情刷新失败仅展示在站位区，状态保持本地收藏且不额外 toast */
      });
    }
    return reloadFavorites({ force: true });
  }, [section, view, detailEntry, detailQuery, reloadFavorites, reloadPlans]);

  return {
    view,
    section,
    entries: favorites.entries,
    championCacheStamp: championPrefetch.data
      ? (dataCache.getChampions(filters.region)?.fetchedAt ?? 1)
      : 0,
    loading,
    error,
    busyIds,
    candidates,
    compareSelection: effectiveSelection,
    detailComp,
    detailPositioning,
    detailLoading: !!detailLoading,
    detailError,
    detailData,
    isDetailFavorite,
    isDetailInCompare,
    compareFull,
    favoritePending,
    plans: myPlans.plans,
    plansLoading: myPlans.loading,
    plansError: myPlans.error,
    plansBusyIds: myPlans.busyIds,
    editingPlanId,
    compImport,
    switchSection,
    switchView,
    reloadFavorites,
    reloadPlans,
    openDetail,
    openPlanCreate,
    openPlanEdit,
    backToList,
    toggleComparePick,
    toggleFavorite,
    removeFavorite,
    deletePlan,
    toggleCompare,
    retryDetail,
    refresh,
  };
}
