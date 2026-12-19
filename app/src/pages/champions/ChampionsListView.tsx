import { useMemo } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { Champion } from '../../types';
import { asText, formatDateTime } from '../../lib/format';
import { regionLabel, tierLabel } from '../../lib/labels';
import { costFilterText } from '../../lib/championSearch';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { PageScroll } from '../../shell/PageScroll';
import { SearchBox, StateBlock, Tag } from '../../components/ui';
import { PageOverview } from '../../components/data';
import { selectVisibleChampions } from './championLogic';
import type { CostToken } from './championLogic';
import { useChampionsListData } from './useChampionsData';
import { CostFilterChips } from './CostFilterChips';
import { ChampionCard } from './ChampionCard';

export interface ChampionsListViewProps {
  region: string;
  tier: string;
  /** 输入框即时值（含未防抖内容） */
  search: string;
  /** 140ms 防抖后用于过滤的关键词 */
  query: string;
  costs: readonly CostToken[];
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onToggleCost: (raw: string) => void;
  onClearFilters: () => void;
  onOpen: (champ: Champion) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
}

/** 英雄列表视图：固定头部（搜索 + 费用 chips + 概览）+ PageScroll > #champ-content。 */
export function ChampionsListView({
  region,
  tier,
  search,
  query,
  costs,
  onSearchChange,
  onClearSearch,
  onToggleCost,
  onClearFilters,
  onOpen,
  scrollRef,
}: ChampionsListViewProps) {
  const model = useChampionsListData(region);
  const { loading, error, hasData, champions, meta, cache, refresh } = model;

  usePageStatus({
    loading,
    error,
    cache: loading || error ? null : cache,
    meta: loading || error ? null : meta,
  });
  useRegisterRefresh(refresh);

  const handleRetry = () => {
    void refresh().catch(() => undefined);
  };

  const showOverview = !loading && !error && hasData;
  const overviewParts: ReactNode[] = [];
  const overviewTags: ReactNode[] = [];
  if (showOverview) {
    overviewParts.push(
      <span key="count">
        共 <strong>{champions.length}</strong> 名英雄
      </span>,
      <span key="scope">
        统计口径：段位 <strong>{tierLabel(tier)}</strong> · 区域 <strong>{regionLabel(region)}</strong>
      </span>,
    );
    const updatedAt = meta?.updatedAt;
    if (updatedAt) {
      overviewParts.push(
        <span key="updated">
          数据更新于 <span title={String(updatedAt)}>{formatDateTime(updatedAt)}</span>
        </span>,
      );
    }
    if (cache && cache.fromCache) {
      overviewTags.push(
        <Tag key="cache" variant="warn">
          当前为离线缓存回退
        </Tag>,
      );
    }
  }

  const rawQuery = query.trim();
  const filtered = useMemo(
    () => selectVisibleChampions(champions, rawQuery, costs),
    [champions, rawQuery, costs],
  );

  let content: ReactNode;
  if (loading) {
    content = <StateBlock kind="loading" loadingText="正在加载英雄数据…" skeletonCount={2} />;
  } else if (error) {
    content = (
      <StateBlock
        kind="error"
        title="加载英雄失败"
        description={error}
        actionLabel="重试"
        onAction={handleRetry}
      />
    );
  } else if (!champions.length) {
    content = (
      <StateBlock
        kind="empty"
        title="暂无英雄数据"
        description="op.gg 未返回英雄列表，可稍后点击刷新重试。"
        actionLabel="重新加载"
        onAction={handleRetry}
      />
    );
  } else {
    const summary = (
      <div className="list-summary muted">
        {'显示 '}
        <strong>{filtered.length}</strong>
        {` / ${champions.length} 名英雄`}
        {rawQuery ? ` · 关键词「${rawQuery}」` : ''}
        {costs.length ? ` · 费用筛选 ${costFilterText(costs)}` : ''}
        {' · 按平均名次排行'}
      </div>
    );
    content = (
      <>
        {summary}
        {filtered.length ? (
          <div className="champ-grid">
            {filtered.map((champ, index) => (
              <ChampionCard
                key={`${asText(champ.key) || 'champ'}-${index}`}
                champion={champ}
                onOpen={onOpen}
              />
            ))}
          </div>
        ) : (
          <StateBlock
            kind="empty"
            title="没有匹配的英雄"
            description="当前搜索与费用筛选组合下没有结果，试试清空筛选条件。"
            actionLabel="清空筛选"
            onAction={onClearFilters}
          />
        )}
      </>
    );
  }

  return (
    <div className="page champions-page">
      <div className="champs-toolbar">
        <SearchBox
          id="champ-search"
          value={search}
          onChange={onSearchChange}
          onClear={onClearSearch}
          placeholder="搜索英雄名或羁绊…"
          ariaLabel="搜索英雄"
        />
        <CostFilterChips costs={costs} onToggle={onToggleCost} />
        <PageOverview parts={overviewParts} tags={overviewTags} hidden={!showOverview} />
      </div>
      <PageScroll ref={scrollRef}>
        <div className="champs-content" id="champ-content">
          {content}
        </div>
      </PageScroll>
    </div>
  );
}
