import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { errorMessage } from '../../api/errors';
import { PageOverview } from '../../components/data';
import { SearchBox, SelectField, StateBlock } from '../../components/ui';
import { asArray, asText, formatDateTime } from '../../lib/format';
import { PageScroll } from '../../shell/PageScroll';
import { useAugmentsQuery } from '../../state/query/opggQueries';
import { usePageStatus, useRegisterRefresh } from '../../state/shell/usePageStatus';
import { useToast } from '../../state/toast/ToastProvider';
import type { Augment } from '../../types';
import { AugmentCard } from './AugmentCard';
import {
  DEFAULT_AUGMENT_FILTERS,
  RARITY_FILTER_OPTIONS,
  TIER_FILTER_OPTIONS,
  filterAugments,
  groupAugments,
  rarityLabel,
  tierClassName,
  tierLabelText,
  toRarityFilterValue,
  toTierFilterValue,
} from './augmentLogic';
import type { AugmentFilters } from './augmentLogic';

/** 搜索防抖时长（与旧页面 140ms 一致）。 */
const SEARCH_DEBOUNCE_MS = 140;

/**
 * 强化符文页（对齐旧版 augments 页）：
 * 固定头部（评级说明 + 评级/稀有度筛选 + 搜索 + 概览）+ 唯一滚动区；
 * 数据经 useAugmentsQuery（缓存/刷新/竞态/失败 toast）与 usePageStatus/useRegisterRefresh 接入壳层。
 */
export function AugmentsPage() {
  const toast = useToast();
  const { data, loading, error, refresh } = useAugmentsQuery();
  const meta = data?.meta ?? null;
  const cache = data?.cache ?? null;
  const allAugments = useMemo(() => asArray<Augment>(data?.augments), [data]);

  usePageStatus({
    loading,
    error,
    cache: loading || error ? null : cache,
    meta: loading || error ? null : meta,
  });
  useRegisterRefresh(refresh);

  const [filters, setFilters] = useState<AugmentFilters>({ ...DEFAULT_AUGMENT_FILTERS });
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handleTierChange = useCallback((value: string): void => {
    setFilters((prev) => ({ ...prev, opTier: toTierFilterValue(value) }));
  }, []);

  const handleRarityChange = useCallback((value: string): void => {
    setFilters((prev) => ({ ...prev, rarity: toRarityFilterValue(value) }));
  }, []);

  const handleSearchChange = useCallback((value: string): void => {
    setSearchInput(value);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setAppliedQuery(value);
    }, SEARCH_DEBOUNCE_MS);
  }, []);

  const clearSearch = useCallback((): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchInput('');
    setAppliedQuery('');
  }, []);

  const clearFilters = useCallback((): void => {
    clearSearch();
    setFilters({ ...DEFAULT_AUGMENT_FILTERS });
  }, [clearSearch]);

  const handleRetryLoad = useCallback((): void => {
    void refresh().catch((err: unknown) => {
      toast('加载强化符文失败：' + errorMessage(err), 'error', 3600);
    });
  }, [refresh, toast]);

  const rawQuery = appliedQuery.trim();
  const filtered = useMemo(
    () =>
      filterAugments(allAugments, {
        query: rawQuery,
        opTier: filters.opTier,
        rarity: filters.rarity,
      }),
    [allAugments, rawQuery, filters.opTier, filters.rarity],
  );
  const groups = useMemo(() => groupAugments(filtered), [filtered]);

  const showOverview = !loading && !error && data !== null;
  const overviewParts: ReactNode[] = [];
  const overviewTags: ReactNode[] = [];
  if (showOverview) {
    overviewParts.push(
      <>共 <strong>{allAugments.length}</strong> 个强化符文</>,
    );
    const updatedAt = asText(meta?.updatedAt);
    if (updatedAt) {
      overviewParts.push(
        <>数据更新于 <span title={updatedAt}>{formatDateTime(updatedAt)}</span></>,
      );
    }
    const version = asText(meta?.version);
    if (version) {
      overviewParts.push(<>版本 {version}</>);
    }
    if (cache?.fromCache) {
      overviewTags.push(<span className="tag tag-warn">当前为离线缓存回退</span>);
    }
  }

  let content: ReactNode;
  if (loading) {
    content = <StateBlock kind="loading" loadingText="正在加载强化符文数据…" skeletonCount={3} />;
  } else if (error) {
    content = (
      <StateBlock
        kind="error"
        title="加载强化符文失败"
        description={error}
        actionLabel="重试"
        onAction={handleRetryLoad}
      />
    );
  } else if (allAugments.length === 0) {
    content = (
      <StateBlock
        kind="empty"
        title="暂无强化符文数据"
        description="op.gg 未返回可展示的强化符文梯度，可稍后点击刷新重试。"
        actionLabel="重新加载"
        onAction={handleRetryLoad}
      />
    );
  } else {
    const summaryDetail =
      (rawQuery ? ` · 关键词「${rawQuery}」` : '') +
      (filters.opTier !== 'all' ? ` · 评级 ${tierLabelText(filters.opTier)}` : '') +
      (filters.rarity !== 'all' ? ` · 稀有度 ${rarityLabel(filters.rarity)}` : '');
    const summary = (
      <div className="list-summary muted">
        {'显示 '}
        <strong>{filtered.length}</strong>
        {` / ${allAugments.length} 个符文${summaryDetail}`}
      </div>
    );
    if (filtered.length === 0) {
      content = (
        <>
          {summary}
          <StateBlock
            kind="empty"
            title="没有匹配的强化符文"
            description="试试更换评级、稀有度或清空搜索关键词。"
            actionLabel="清空筛选"
            onAction={clearFilters}
          />
        </>
      );
    } else {
      content = (
        <>
          {summary}
          {groups.map((group) => {
            const cls = tierClassName(group.key);
            return (
              <section key={group.key} className="aug-group" data-tier={group.key}>
                <div className={`aug-group-head aug-group-${cls}`}>
                  <span className={`aug-tier-badge aug-tier-${cls}`}>{group.label}</span>
                  <span className="aug-group-title">{group.title}</span>
                  <span className="aug-group-count">{group.items.length} 个</span>
                </div>
                <div className="aug-group-list">
                  {group.items.map((augment, index) => (
                    <AugmentCard key={`${group.key}-${index}`} augment={augment} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      );
    }
  }

  return (
    <div className="page aug-page">
      <div className="aug-toolbar">
        <div className="aug-notice" role="note">
          <span className="aug-notice-icon" aria-hidden="true">
            ⓘ
          </span>
          <span className="aug-notice-text">
            <strong>评级说明</strong>：OP.GG 编辑评级，无胜率/选择率数据（评级为编辑主观梯度，不代表实际胜率或选取率）。
          </span>
        </div>
        <div className="filter-bar aug-filter-bar">
          <SelectField
            label="评级"
            ariaLabel="按评级筛选"
            value={filters.opTier}
            options={TIER_FILTER_OPTIONS}
            onChange={handleTierChange}
          />
          <SelectField
            label="稀有度"
            ariaLabel="按稀有度筛选"
            value={filters.rarity}
            options={RARITY_FILTER_OPTIONS}
            onChange={handleRarityChange}
          />
        </div>
        <SearchBox
          id="aug-search"
          value={searchInput}
          onChange={handleSearchChange}
          onClear={clearSearch}
          placeholder="搜索符文名称或描述…"
          ariaLabel="搜索强化符文"
        />
        <PageOverview parts={overviewParts} tags={overviewTags} hidden={!showOverview} />
      </div>
      <PageScroll>
        <div className="aug-content" id="aug-content">
          {content}
        </div>
      </PageScroll>
    </div>
  );
}
