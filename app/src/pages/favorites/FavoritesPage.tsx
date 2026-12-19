/**
 * 收藏 / 对比页（对齐旧版 favorites 页）：
 * - 顶部 Segmented：我的收藏（数量） / 阵容对比；支持路由参数 view=compare 直达对比视图
 * - 列表：loading / error 重试 / 空态 / 摘要 / 收藏卡（打开详情、移除）
 * - 对比：候选 = 收藏 ∪ 对比篮；本地点选 2–3 个；并排对比表
 * - 收藏详情：先用收藏快照，再经 dataCache/compDetail 补站位（失败仅站位区错误+重试，不 toast）
 * - 滚动：切换视图归零；进入详情保存列表滚动，返回时恢复（下一帧再设一次，对齐旧行为）
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { FavoriteEntry } from '../../types';
import type { StatusInput } from '../../lib/statusModel';
import { PageScroll } from '../../shell/PageScroll';
import { useShell } from '../../state/shell/ShellProvider';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { FavoritesTop } from './FavoritesTop';
import { FavoritesListView } from './FavoritesListView';
import { FavoritesCompareView } from './FavoritesCompareView';
import { FavoriteDetailView } from './FavoriteDetailView';
import { useFavoritesData } from './useFavoritesData';

/**
 * 从路由参数解析初始视图：兼容 `{ view: 'compare' }`（旧 navigate 形态）与
 * `{ favorites: { view: 'compare' } }`（PageParams 类型形态）；其余默认列表。
 */
export function initialViewFromParams(params: unknown): 'list' | 'compare' {
  if (!params || typeof params !== 'object') return 'list';
  const legacyView: unknown = Reflect.get(params, 'view');
  if (legacyView === 'compare') return 'compare';
  const nested: unknown = Reflect.get(params, 'favorites');
  if (nested && typeof nested === 'object') {
    const nestedView: unknown = Reflect.get(nested, 'view');
    if (nestedView === 'compare') return 'compare';
  }
  return 'list';
}

export function FavoritesPage() {
  const { params, navigate } = useShell();
  const [initialView] = useState<'list' | 'compare'>(() => initialViewFromParams(params));
  const data = useFavoritesData(initialView);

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
  }, [data.view]);

  /* ------------------------------ 页面状态 / 刷新 ------------------------------ */

  let status: StatusInput;
  if (data.view === 'detail') {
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

  /* ------------------------------ 事件编排（滚动保存/恢复） ------------------------------ */

  const handleSwitch = useCallback(
    (target: 'list' | 'compare'): void => {
      if (target === data.view) return;
      if (data.switchView(target)) pendingScrollRef.current = 0;
    },
    [data.view, data.switchView],
  );

  const handleOpen = useCallback(
    (entry: FavoriteEntry): void => {
      const top = scrollRef.current ? scrollRef.current.scrollTop : 0;
      if (!data.openDetail(entry)) return;
      listScrollRef.current = top;
      pendingScrollRef.current = 0;
    },
    [data.openDetail],
  );

  const handleBack = useCallback((): void => {
    pendingScrollRef.current = listScrollRef.current;
    data.backToList();
  }, [data.backToList]);

  const handleGoComps = useCallback((): void => {
    navigate('comps');
  }, [navigate]);

  const handleRetryFavorites = useCallback((): void => {
    void data.reloadFavorites({ force: true });
  }, [data.reloadFavorites]);

  const topView: 'list' | 'compare' | null = data.view === 'detail' ? null : data.view;
  const viewClass =
    data.view === 'compare' ? ' compare-page' : data.view === 'detail' ? ' fav-detail-page' : '';

  return (
    <div className={`page favorites-page${viewClass}`}>
      <PageScroll ref={scrollRef}>
        {topView ? (
          <FavoritesTop count={data.entries.length} view={topView} onSwitch={handleSwitch} />
        ) : null}
        {data.view === 'list' ? (
          <FavoritesListView
            entries={data.entries}
            loading={data.loading}
            error={data.error}
            busyIds={data.busyIds}
            dataRevision={data.championCacheStamp}
            onRetry={handleRetryFavorites}
            onGoComps={handleGoComps}
            onOpen={handleOpen}
            onRemove={data.removeFavorite}
          />
        ) : null}
        {data.view === 'compare' ? (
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
        {data.view === 'detail' && data.detailComp ? (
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
