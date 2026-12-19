import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PageParams } from '../../shell/nav';
import type { Champion } from '../../types';
import { asText } from '../../lib/format';
import { resolveFilters } from '../../lib/filters';
import { useFiltersSnapshot } from '../../state/filters/FiltersProvider';
import { toggleCostFilter } from './championLogic';
import type { CostToken } from './championLogic';
import { ChampionsListView } from './ChampionsListView';
import { ChampionDetailView } from './ChampionDetailView';
import { CHAMPION_DETAIL_DEFAULT_TIER } from './championTier';

/** 搜索防抖窗口（毫秒，与旧 util.debounce(…, 140) 一致）。 */
const SEARCH_DEBOUNCE_MS = 140;

interface ChampionsPageProps {
  params: PageParams;
}

/**
 * 英雄页容器：挂载时对全局筛选做快照（region/tier/window），管理列表/详情视图切换、
 * 搜索防抖（输入即时值 + 140ms 后的过滤词）、费用多选、列表滚动位置记忆与返回恢复。
 */
export function ChampionsPage(_props: ChampionsPageProps) {
  const snapshot = useFiltersSnapshot();
  const filters = useMemo(() => resolveFilters(snapshot), [snapshot]);

  const [view, setView] = useState<'list' | 'detail'>('list');
  const [detailKey, setDetailKey] = useState('');
  const [detailChampion, setDetailChampion] = useState<Champion | null>(null);
  // 本页段位筛选（默认 ALL = 全部段位）；仅影响详情查询，列表仍按 region。
  const [detailTier, setDetailTier] = useState<string>(CHAMPION_DETAIL_DEFAULT_TIER);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [costs, setCosts] = useState<CostToken[]>([]);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listScrollRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const cancelSearchTimer = useCallback((): void => {
    if (searchTimerRef.current !== null) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      cancelSearchTimer();
    },
    [cancelSearchTimer],
  );

  const handleSearchChange = useCallback(
    (value: string): void => {
      setSearch(value);
      cancelSearchTimer();
      searchTimerRef.current = setTimeout(() => {
        searchTimerRef.current = null;
        setQuery(value);
      }, SEARCH_DEBOUNCE_MS);
    },
    [cancelSearchTimer],
  );

  const handleClearSearch = useCallback((): void => {
    cancelSearchTimer();
    setSearch('');
    setQuery('');
  }, [cancelSearchTimer]);

  const handleToggleCost = useCallback((raw: string): void => {
    setCosts((prev) => toggleCostFilter(prev, raw));
  }, []);

  const handleClearFilters = useCallback((): void => {
    cancelSearchTimer();
    setSearch('');
    setQuery('');
    setCosts([]);
  }, [cancelSearchTimer]);

  const handleOpen = useCallback((champ: Champion): void => {
    const key = asText(champ && champ.key);
    if (!key) return;
    listScrollRef.current = scrollRef.current ? scrollRef.current.scrollTop : 0;
    setDetailChampion(champ);
    setDetailKey(key);
    setView('detail');
  }, []);

  const handleBack = useCallback((): void => {
    setDetailChampion(null);
    setDetailKey('');
    setView('list');
  }, []);

  // 返回列表：同步 + requestAnimationFrame 恢复列表滚动位置（对齐旧 backToList）。
  useLayoutEffect(() => {
    if (view !== 'list') return undefined;
    const el = scrollRef.current;
    if (!el) return undefined;
    const top = listScrollRef.current;
    el.scrollTop = top;
    let rafId: number | null = null;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        if (scrollRef.current === el) el.scrollTop = top;
      });
    }
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    };
  }, [view]);

  if (view === 'detail' && detailKey) {
    return (
      <ChampionDetailView
        championKey={detailKey}
        fallbackChampion={detailChampion}
        filters={filters}
        tier={detailTier}
        onTierChange={setDetailTier}
        onBack={handleBack}
      />
    );
  }

  return (
    <ChampionsListView
      region={filters.region}
      tier={filters.tier}
      search={search}
      query={query}
      costs={costs}
      onSearchChange={handleSearchChange}
      onClearSearch={handleClearSearch}
      onToggleCost={handleToggleCost}
      onClearFilters={handleClearFilters}
      onOpen={handleOpen}
      scrollRef={scrollRef}
    />
  );
}
