import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { ItemsListMode } from '../../types';
import type { PageParams } from '../../shell/nav';
import type { StatusInput } from '../../lib/statusModel';
import { errorMessage } from '../../api/errors';
import { asText } from '../../lib/format';
import { useFiltersSnapshot } from '../../state/filters/FiltersProvider';
import { useItemsGuideQuery, useItemStatsQuery } from '../../state/query/opggQueries';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useToast } from '../../state/toast/ToastProvider';
import { Button, StateBlock } from '../../components/ui';
import { PageScroll } from '../../shell/PageScroll';
import { ItemsListView } from './ItemsListView';
import { ItemDetailView } from './ItemDetailView';
import type { ItemDetailHandle } from './ItemDetailView';
import {
  DEFAULT_ITEM_TIER,
  DEFAULT_RANK_CATEGORY,
  DEFAULT_RANK_SORT_KEY,
  RANK_CATEGORIES,
} from './itemRankLogic';
import type { RankSortDir, RankSortKey } from './itemRankLogic';
import { useDebouncedSearch, useGuideModel } from './useItemsData';

/** 装备页：图鉴（合成速查 + 全部装备）/ 排行（opgg_item_stats）/ 详情（含适配英雄排行）。 */
export function ItemsPage(_props: { params: PageParams }) {
  const toast = useToast();
  const filters = useFiltersSnapshot();
  const guideQuery = useItemsGuideQuery();
  const guideModel = useGuideModel(guideQuery.data);
  const search = useDebouncedSearch(140);
  const flushSearch = search.flush;

  // 本页段位筛选（默认 ALL = 全部段位）；仅影响排行统计与装备详情查询，region 仍取全局筛选快照
  const [tier, setTier] = useState<string>(DEFAULT_ITEM_TIER);
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [listMode, setListMode] = useState<ItemsListMode>('guide');
  const pageFilters = useMemo(() => ({ ...filters, tier }), [filters, tier]);
  // 图鉴模式不预取排行统计；切到「排行」模式后才启用 stats 查询（tier 变化时 key 变化自动重拉）
  const statsQuery = useItemStatsQuery(pageFilters, listMode === 'rank');
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [rankCategory, setRankCategory] = useState<string>(DEFAULT_RANK_CATEGORY);
  const [rankSortKey, setRankSortKey] = useState<RankSortKey>(DEFAULT_RANK_SORT_KEY);
  const [rankSortDir, setRankSortDir] = useState<RankSortDir>('asc');
  const [selectedRaw, setSelectedRaw] = useState<string[]>([]);

  const selected = useMemo(
    () => selectedRaw.filter((k) => guideModel.compIndex.has(k)).slice(0, 2),
    [selectedRaw, guideModel.compIndex],
  );

  const pageScrollRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef(0);
  const pendingRestoreRef = useRef<number | null>(null);
  const detailRef = useRef<ItemDetailHandle>(null);

  const rankActive = view === 'list' && listMode === 'rank';
  const status = useMemo<StatusInput>(() => {
    if (rankActive) {
      if (statsQuery.error) {
        return { loading: false, error: statsQuery.error, cache: null, meta: null, local: false, label: '' };
      }
      if (statsQuery.loading || !statsQuery.data) {
        return { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
      }
      const data = statsQuery.data;
      return {
        loading: false,
        error: null,
        cache: data && typeof data.cache === 'object' ? data.cache : null,
        meta: data && typeof data.meta === 'object' ? data.meta : null,
        local: false,
        label: '',
      };
    }
    if (guideQuery.error) {
      return { loading: false, error: guideQuery.error, cache: null, meta: null, local: false, label: '' };
    }
    if (guideQuery.loading) {
      return { loading: true, error: null, cache: null, meta: null, local: false, label: '' };
    }
    const data = guideQuery.data;
    return {
      loading: false,
      error: null,
      cache: data && typeof data.cache === 'object' ? data.cache : null,
      meta: data && typeof data.meta === 'object' ? data.meta : null,
      local: false,
      label: '',
    };
  }, [rankActive, statsQuery.error, statsQuery.loading, statsQuery.data, guideQuery.error, guideQuery.loading, guideQuery.data]);
  usePageStatus(status);

  const forceGuide = useCallback((): Promise<void> => {
    return guideQuery.refresh().catch((err: unknown) => {
      toast('加载装备图鉴失败：' + errorMessage(err), 'error', 3600);
    });
  }, [guideQuery.refresh, toast]);

  const forceStats = useCallback((): Promise<void> => {
    return statsQuery.refresh().catch((err: unknown) => {
      toast('加载装备排行失败：' + errorMessage(err), 'error', 3600);
    });
  }, [statsQuery.refresh, toast]);

  const handleRefresh = useCallback(async (): Promise<void> => {
    const tasks: Promise<void>[] = [forceGuide()];
    if (view === 'detail' && detailKey) {
      const handle = detailRef.current;
      if (handle) tasks.push(handle.reload());
    }
    if (view === 'list' && listMode === 'rank') tasks.push(forceStats());
    await Promise.all(tasks);
  }, [forceGuide, forceStats, view, detailKey, listMode]);
  useRegisterRefresh(handleRefresh);

  useLayoutEffect(() => {
    const el = pageScrollRef.current;
    if (view === 'detail') {
      pendingRestoreRef.current = null;
      if (el) el.scrollTop = 0;
      return;
    }
    const target = pendingRestoreRef.current;
    if (target === null) return;
    pendingRestoreRef.current = null;
    if (el) el.scrollTop = target;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const node = pageScrollRef.current;
        if (node) node.scrollTop = target;
      });
    }
  }, [view, detailKey]);

  const openItem = useCallback(
    (rawKey: string): void => {
      const target = asText(rawKey);
      if (!target || !guideModel.itemByKey.has(target)) {
        toast('未找到该装备', 'warn', 2400);
        return;
      }
      if (view === 'list') {
        listScrollRef.current = pageScrollRef.current ? pageScrollRef.current.scrollTop : 0;
      }
      pendingRestoreRef.current = null;
      setView('detail');
      setDetailKey(target);
    },
    [guideModel.itemByKey, view, toast],
  );

  const backToList = useCallback((): void => {
    pendingRestoreRef.current = listScrollRef.current || 0;
    setView('list');
    setDetailKey(null);
  }, []);

  const switchListMode = useCallback(
    (rawMode: string): void => {
      const next: ItemsListMode = rawMode === 'rank' ? 'rank' : 'guide';
      if (next === listMode) return;
      flushSearch();
      listScrollRef.current = 0;
      pendingRestoreRef.current = null;
      setListMode(next);
      const el = pageScrollRef.current;
      if (el) el.scrollTop = 0;
    },
    [listMode, flushSearch],
  );

  const switchRankCategory = useCallback(
    (rawKey: string): void => {
      const next = asText(rawKey).trim().toLowerCase();
      const known = RANK_CATEGORIES.some((c) => c.key === next);
      if (!known) return;
      if (next === rankCategory) return;
      flushSearch();
      setRankCategory(next);
    },
    [rankCategory, flushSearch],
  );

  const changeTier = useCallback(
    (rawTier: string): void => {
      const next = asText(rawTier).trim();
      if (!next || next === tier) return;
      setTier(next);
    },
    [tier],
  );

  const changeRankSort = useCallback((key: RankSortKey, dir: RankSortDir): void => {
    setRankSortKey(key);
    setRankSortDir(dir);
  }, []);

  const pickComponent = useCallback(
    (rawKey: string): void => {
      const target = asText(rawKey);
      if (!target || !guideModel.compIndex.has(target)) return;
      const idx = selected.indexOf(target);
      if (idx >= 0) {
        setSelectedRaw(selected.filter((_, i) => i !== idx));
      } else if (selected.length >= 2) {
        toast('最多选择 2 个基础散件，请先取消一个已选散件', 'warn', 2400);
      } else {
        setSelectedRaw([...selected, target]);
      }
    },
    [guideModel.compIndex, selected, toast],
  );

  const clearSelection = useCallback((): void => {
    setSelectedRaw([]);
  }, []);

  const detailItem = detailKey ? guideModel.itemByKey.get(detailKey) ?? null : null;

  if (view === 'detail') {
    const backBar = (
      <div className="detail-topbar">
        <Button variant="ghost" size="sm" className="detail-back" onClick={backToList}>
          ← 返回装备列表
        </Button>
        <span className="muted">装备图鉴</span>
      </div>
    );
    let detailBody: ReactNode;
    if (guideQuery.loading && !guideModel.items.length) {
      detailBody = <StateBlock kind="loading" loadingText="正在加载装备图鉴…" skeletonCount={3} />;
    } else if (guideQuery.error && !guideModel.items.length) {
      detailBody = (
        <StateBlock
          kind="error"
          title="加载装备图鉴失败"
          description={guideQuery.error}
          actionLabel="重试"
          onAction={() => {
            void forceGuide();
          }}
        />
      );
    } else if (!detailItem || !detailKey) {
      detailBody = (
        <StateBlock
          kind="empty"
          title="未找到该装备"
          description="该装备可能已不在当前图鉴数据中，请返回列表重新选择。"
          actionLabel="返回装备列表"
          onAction={backToList}
        />
      );
    } else {
      detailBody = (
        <ItemDetailView
          key={detailKey}
          ref={detailRef}
          detailKey={detailKey}
          region={filters.region}
          tier={tier}
          item={detailItem}
          itemByKey={guideModel.itemByKey}
          finished={guideModel.finished}
          onOpenItem={openItem}
        />
      );
    }
    return (
      <div className="page items-page detail-page">
        <PageScroll ref={pageScrollRef}>
          {backBar}
          {detailBody}
        </PageScroll>
      </div>
    );
  }

  return (
    <ItemsListView
      listMode={listMode}
      tier={tier}
      rankCategory={rankCategory}
      rankSortKey={rankSortKey}
      rankSortDir={rankSortDir}
      searchInput={search.input}
      appliedSearch={search.applied}
      selected={selected}
      model={guideModel}
      guideLoading={guideQuery.loading}
      guideError={guideQuery.error}
      guideReady={guideQuery.data !== null}
      statsLoading={statsQuery.loading}
      statsError={statsQuery.error}
      statsData={statsQuery.data}
      scrollRef={pageScrollRef}
      onSearchChange={search.change}
      onClearSearch={search.clear}
      onSwitchListMode={switchListMode}
      onPickComponent={pickComponent}
      onClearSelection={clearSelection}
      onOpenItem={openItem}
      onSwitchRankCategory={switchRankCategory}
      onChangeRankSort={changeRankSort}
      onTierChange={changeTier}
      onRetryGuide={() => {
        void forceGuide();
      }}
      onRetryStats={() => {
        void forceStats();
      }}
    />
  );
}
