/**
 * 阵容页（comps）：同页切换列表 / 详情，负责列表滚动位置的保存与返回恢复
 * （PageScroll ref + useLayoutEffect + rAF，对齐旧 comps.js openDetail / backToList）。
 */
import { useCallback, useLayoutEffect, useRef } from 'react';
import type { Comp } from '../../types';
import type { PageParams } from '../../shell/nav';
import { CompareBar } from '../../components/data';
import { useShell } from '../../state/shell/ShellProvider';
import { CompsListView } from './CompsListView';
import { CompDetailView } from './CompDetailView';
import { useCompsData } from './useCompsData';

export function CompsPage(_props: { params: PageParams }) {
  const data = useCompsData();
  const { navigate } = useShell();
  const scrollRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef(0);
  const isDetail = data.view === 'detail';

  const { openDetail, backToList } = data;
  const handleOpen = useCallback(
    (comp: Comp) => {
      // 旧 openDetail：进入详情前记录列表 .page-scroll 的 scrollTop
      listScrollRef.current = scrollRef.current?.scrollTop ?? 0;
      openDetail(comp);
    },
    [openDetail],
  );
  const handleBack = useCallback(() => {
    backToList();
  }, [backToList]);

  // 详情视图滚动归零；返回列表时同步恢复 + requestAnimationFrame 再恢复一次（对齐旧 backToList）
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (isDetail) {
      scroller.scrollTop = 0;
      return;
    }
    const top = listScrollRef.current || 0;
    scroller.scrollTop = top;
    if (typeof requestAnimationFrame === 'function') {
      const raf = requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = top;
      });
      return () => {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      };
    }
    return undefined;
  }, [isDetail]);

  const detailComp = data.detail.comp;
  const canSimulate = !!detailComp && !data.detail.loading && !!data.detail.response;
  const handleSimulate = useCallback(() => {
    if (!detailComp || !data.detail.response) return;
    navigate('favorites', {
      favorites: {
        section: 'myPlans',
        view: 'planEdit',
        compImport: {
          comp: detailComp,
          positioning: data.detail.response.positioning ?? null,
          name: detailComp.name,
        },
      },
    });
  }, [detailComp, data.detail.response, navigate]);

  return (
    <div className={isDetail ? 'page comps-page detail-page' : 'page comps-page'}>
      {isDetail ? (
        <CompDetailView
          scrollRef={scrollRef}
          comp={detailComp}
          response={data.detail.response}
          loading={data.detail.loading}
          error={data.detail.error}
          isFavorite={detailComp ? data.isFavorite(detailComp.id) : false}
          favoriteBusy={detailComp ? data.favoriteBusyIds.has(detailComp.id) : false}
          inCompare={detailComp ? data.compare.inCompare(detailComp.id) : false}
          compareFull={data.compare.count >= data.compare.max}
          onBack={handleBack}
          onToggleFavorite={data.toggleFavorite}
          onToggleCompare={data.compare.toggle}
          onRetryDetail={data.retryDetail}
          onSimulate={canSimulate ? handleSimulate : undefined}
        />
      ) : (
        <CompsListView
          scrollRef={scrollRef}
          filters={data.filters}
          onFilterChange={data.changeFilter}
          onPatchChange={data.changePatch}
          searchInput={data.searchInput}
          searchQuery={data.searchQuery}
          onSearchInput={data.changeSearch}
          onApplySearch={data.applySearch}
          onClearSearch={data.clearSearch}
          includeEmblem={data.includeEmblem}
          onIncludeEmblemChange={data.setIncludeEmblem}
          loading={data.list.loading}
          error={data.list.error}
          comps={data.list.comps}
          meta={data.list.meta}
          cache={data.list.cache}
          isFavorite={data.isFavorite}
          favoriteBusyIds={data.favoriteBusyIds}
          onToggleFavorite={data.toggleFavorite}
          inCompare={data.compare.inCompare}
          onToggleCompare={data.compare.toggle}
          onOpen={handleOpen}
          onRetry={data.retryList}
        />
      )}
      <CompareBar
        count={data.compare.count}
        max={data.compare.max}
        visible={data.compare.count > 0}
        onClear={data.compare.clear}
        onGo={data.compare.goCompare}
      />
    </div>
  );
}
