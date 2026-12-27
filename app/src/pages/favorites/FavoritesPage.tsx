/**
 * 收藏页：大数据收藏（列表/对比/详情） + 我的创建（模拟器方案）。
 * - 顶部分段：大数据收藏 | 我的创建；“创建”进入模拟页空白新建
 * - 大数据收藏：列表/对比/详情；compare 入口在大数据列表内；详情可返回并恢复滚动
 * - 我的创建：simulator_plans 三态列表；查看在模拟页加载方案
 * - 刷新按当前分区：大数据刷新收藏/详情；我的创建刷新方案
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { FavoriteEntry } from '../../types';
import type { StatusInput } from '../../lib/statusModel';
import { PageScroll } from '../../shell/PageScroll';
import { useShell } from '../../state/shell/ShellProvider';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { SimulatorEditor } from '../simulator';
import { FavoritesTop } from './FavoritesTop';
import { FavoritesListView } from './FavoritesListView';
import { FavoritesCompareView } from './FavoritesCompareView';
import { FavoriteDetailView } from './FavoriteDetailView';
import { MyPlansListView } from './MyPlansListView';
import { useFavoritesData } from './useFavoritesData';

/**
 * 从路由参数解析初始视图：兼容 `{ view: 'compare' }`（旧 navigate 形态）与
 * `{ favorites: { view: 'compare' } }`（PageParams 类型形态）；其余默认列表。
 */
export interface FavoritesInitialParams {
  section?: 'bigData' | 'myPlans';
  view?: 'list' | 'compare' | 'detail' | 'planEdit';
  planId?: string | null;
  compImport?: { comp: unknown; positioning?: unknown; name?: string } | null;
}

export function initialFavoritesFromParams(params: unknown): FavoritesInitialParams {
  if (!params || typeof params !== 'object') return { section: 'bigData', view: 'list' };
  const legacyView: unknown = Reflect.get(params, 'view');
  const nested: unknown = Reflect.get(params, 'favorites');
  if (nested && typeof nested === 'object') {
    const view = Reflect.get(nested, 'view');
    const section = Reflect.get(nested, 'section');
    const planId = Reflect.get(nested, 'planId');
    const compImportRaw = Reflect.get(nested, 'compImport');
    const compImport = compImportRaw && typeof compImportRaw === 'object' && Reflect.get(compImportRaw, 'comp')
      ? {
          comp: Reflect.get(compImportRaw, 'comp'),
          positioning: Reflect.get(compImportRaw, 'positioning'),
          name: typeof Reflect.get(compImportRaw, 'name') === 'string' ? (Reflect.get(compImportRaw, 'name') as string) : undefined,
        }
      : null;
    if (view === 'planEdit') {
      return {
        section: section === 'bigData' ? 'bigData' : 'myPlans',
        view: 'planEdit',
        planId: typeof planId === 'string' ? planId : null,
        compImport,
      };
    }
    if (view === 'compare') return { section: 'bigData', view: 'compare' };
    if (view === 'detail') return { section: 'bigData', view: 'detail' };
    if (view === 'list') return { section: section === 'myPlans' ? 'myPlans' : 'bigData', view: 'list' };
  }
  if (legacyView === 'compare') return { section: 'bigData', view: 'compare' };
  return { section: 'bigData', view: 'list' };
}

export function FavoritesPage() {
  const { params, navigate } = useShell();
  const [initial] = useState<FavoritesInitialParams>(() => initialFavoritesFromParams(params));
  const data = useFavoritesData(initial);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef(0);
  const pendingScrollRef = useRef<number | null>(null);

  const applyScrollTop = (top: number): void => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = top;
    if (top !== 0 && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = top;
      });
    }
  };

  useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    if (pending === null) return;
    pendingScrollRef.current = null;
    applyScrollTop(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.view, data.section]);

  /* ------------------------------ 页面状态 / 刷新 ------------------------------ */

  let status: StatusInput;
  if (data.view === 'planEdit') {
    status = { loading: false, error: null, cache: null, meta: null, local: true, label: '我的创建' };
  } else if (data.section === 'myPlans') {
    if (data.plansLoading) {
      status = { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
    } else if (data.plansError) {
      status = { loading: false, error: data.plansError, cache: null, meta: null, local: false, label: '' };
    } else {
      status = { loading: false, error: null, cache: null, meta: null, local: true, label: '我的创建' };
    }
  } else if (data.view === 'detail') {
    const resp = data.detailData;
    if (resp && !data.detailError) {
      status = {
        loading: false,
        error: null,
        cache: resp.cache ? resp.cache : null,
        meta: resp.meta ? resp.meta : null,
        local: false,
        label: '',
      };
    } else {
      status = { loading: false, error: null, cache: null, meta: null, local: true, label: '本地收藏' };
    }
  } else if (data.loading) {
    status = { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
  } else if (data.error) {
    status = { loading: false, error: data.error, cache: null, meta: null, local: false, label: '' };
  } else {
    status = { loading: false, error: null, cache: null, meta: null, local: true, label: '本地收藏' };
  }
  usePageStatus(status);
  useRegisterRefresh(data.refresh);

  /* ------------------------------ 事件编排 ------------------------------ */

  const handleSwitchSection = useCallback(
    (target: 'bigData' | 'myPlans'): void => {
      if (target === data.section && !(data.section === 'bigData' && data.view !== 'list')) return;
      if (data.section === 'bigData' && data.view === 'list') {
        listScrollRef.current = scrollRef.current ? scrollRef.current.scrollTop : 0;
      }
      data.switchSection(target);
      pendingScrollRef.current = 0;
    },
    [data],
  );

  const handleSwitchView = useCallback(
    (target: 'list' | 'compare'): void => {
      if (data.section === 'bigData' && target === data.view) return;
      if (data.switchView(target)) pendingScrollRef.current = 0;
    },
    [data],
  );

  const handleOpen = useCallback(
    (entry: FavoriteEntry): void => {
      const top = scrollRef.current ? scrollRef.current.scrollTop : 0;
      if (!data.openDetail(entry)) return;
      listScrollRef.current = top;
      pendingScrollRef.current = 0;
    },
    [data],
  );

  const handleBack = useCallback((): void => {
    pendingScrollRef.current = listScrollRef.current;
    data.backToList();
  }, [data]);

  const handleGoComps = useCallback((): void => {
    navigate('comps');
  }, [navigate]);

  const handleCreate = useCallback((): void => {
    data.openPlanCreate();
    pendingScrollRef.current = 0;
  }, [data]);

  const handleViewPlan = useCallback(
    (planId: string): void => {
      if (!planId) return;
      data.openPlanEdit(planId);
      pendingScrollRef.current = 0;
    },
    [data],
  );

  const handlePlanSaved = useCallback((): void => {
    void data.reloadPlans();
  }, [data]);

  const handleRetryFavorites = useCallback((): void => {
    void data.reloadFavorites({ force: true });
  }, [data.reloadFavorites]);

  const handleRetryPlans = useCallback((): void => {
    void data.reloadPlans();
  }, [data.reloadPlans]);

  const showTop = data.view !== 'detail';
  const planEdit = data.view === 'planEdit';
  const viewClass =
    data.section === 'bigData' && data.view === 'compare'
      ? ' compare-page'
      : data.section === 'bigData' && data.view === 'detail'
        ? ' fav-detail-page'
        : '';

  return (
    <div className={`page favorites-page${viewClass}`}>
      <PageScroll ref={scrollRef}>
        {showTop ? (
          <FavoritesTop
            section={data.section}
            bigCount={data.entries.length}
            myCount={data.plans.length}
            planEdit={planEdit}
            editingPlanId={data.editingPlanId}
            onSwitchSection={handleSwitchSection}
            onCreate={handleCreate}
            onBack={handleBack}
          />
        ) : null}

        {planEdit ? (
          <SimulatorEditor
            key={data.editingPlanId ?? (data.compImport ? 'comp-import' : 'new')}
            initialPlanId={data.editingPlanId}
            initialCompImport={data.compImport}
            onSaved={handlePlanSaved}
          />
        ) : null}

        {data.section === 'myPlans' && !planEdit ? (
          <MyPlansListView
            plans={data.plans}
            loading={data.plansLoading}
            error={data.plansError}
            busyIds={data.plansBusyIds}
            onRetry={handleRetryPlans}
            onCreate={handleCreate}
            onView={handleViewPlan}
            onDelete={data.deletePlan}
          />
        ) : null}

        {data.section === 'bigData' && data.view === 'list' ? (
          <FavoritesListView
            entries={data.entries}
            loading={data.loading}
            error={data.error}
            busyIds={data.busyIds}
            dataRevision={data.championCacheStamp}
            onRetry={handleRetryFavorites}
            onGoComps={handleGoComps}
            onCompare={() => handleSwitchView('compare')}
            onOpen={handleOpen}
            onRemove={data.removeFavorite}
          />
        ) : null}

        {data.section === 'bigData' && data.view === 'compare' ? (
          <FavoritesCompareView
            loading={data.loading}
            error={data.error}
            candidates={data.candidates}
            selection={data.compareSelection}
            onTogglePick={data.toggleComparePick}
            onRetry={handleRetryFavorites}
            onGoComps={handleGoComps}
          />
        ) : null}

        {data.section === 'bigData' && data.view === 'detail' && data.detailComp ? (
          <FavoriteDetailView
            comp={data.detailComp}
            positioning={data.detailPositioning}
            loading={data.detailLoading}
            error={data.detailError}
            onRetry={data.retryDetail}
            onBack={handleBack}
            isFavorite={data.isDetailFavorite}
            favoritePending={data.favoritePending}
            onToggleFavorite={data.toggleFavorite}
            inCompare={data.isDetailInCompare}
            compareFull={data.compareFull}
            onToggleCompare={data.toggleCompare}
          />
        ) : null}
      </PageScroll>
    </div>
  );
}
