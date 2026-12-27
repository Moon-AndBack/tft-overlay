/**
 * 阵容页列表视图：固定头部 .comps-toolbar（四个筛选下拉无可见 label + 搜索行〔搜索框 / 搜索按钮 / 纹章开关〕
 * + PageOverview）+ 唯一滚动区 PageScroll > .comps-content
 * （loading / error / empty / 纹章隐藏 / 搜索无结果 / Tier 分组 CompCard）。
 */
import { useMemo, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import type { CacheInfo, Comp, CompFilters, CompsMeta } from '../../types';
import { formatDateTime, int } from '../../lib/format';
import { dataCache } from '../../lib/dataCache';
import { PageScroll } from '../../shell/PageScroll';
import { CompCard, PageOverview } from '../../components/data';
import { SearchBox, SelectField, StateBlock, Button } from '../../components/ui';
import {
  REGION_OPTIONS,
  TIER_OPTIONS,
  WINDOW_OPTIONS,
  findPatchChoice,
  patchChoices,
} from './compOptions';
import {
  filterComps,
  filterCompsByEmblem,
  groupComps,
  normalizeSearch,
  overviewInfo,
  tierGroupBadgeText,
  tierGroupTitle,
} from './logic';

export interface CompsListViewProps {
  scrollRef: Ref<HTMLDivElement>;
  filters: CompFilters;
  onFilterChange: (key: keyof CompFilters, value: string) => void;
  /** 切换历史补丁（version / runId 成对；空串 = 最新补丁）。 */
  onPatchChange: (version: string, runId: string) => void;
  searchInput: string;
  searchQuery: string;
  onSearchInput: (value: string) => void;
  /** 立即应用当前搜索词（取消防抖）。 */
  onApplySearch: () => void;
  onClearSearch: () => void;
  includeEmblem: boolean;
  onIncludeEmblemChange: (include: boolean) => void;
  loading: boolean;
  error: string | null;
  comps: readonly Comp[];
  meta: CompsMeta | null;
  cache: CacheInfo | null;
  isFavorite: (id: string) => boolean;
  favoriteBusyIds: ReadonlySet<string>;
  onToggleFavorite: (comp: Comp) => void;
  inCompare: (id: string) => boolean;
  onToggleCompare: (comp: Comp) => void;
  onOpen: (comp: Comp) => void;
  onRetry: () => void;
}

export function CompsListView({
  scrollRef,
  filters,
  onFilterChange,
  onPatchChange,
  searchInput,
  searchQuery,
  onSearchInput,
  onApplySearch,
  onClearSearch,
  includeEmblem,
  onIncludeEmblemChange,
  loading,
  error,
  comps,
  meta,
  cache,
  isFavorite,
  favoriteBusyIds,
  onToggleFavorite,
  inCompare,
  onToggleCompare,
  onOpen,
  onRetry,
}: CompsListViewProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);

  // 补丁下拉：首项「最新补丁」+ meta.patches 历史补丁；选中项用 runId（缺失回退 version）标识。
  const patchOptions = useMemo(() => patchChoices(meta?.patches), [meta]);
  const patchValue = filters.runId || filters.version || '';
  const handlePatchChange = (value: string): void => {
    const choice = findPatchChoice(patchOptions, value);
    onPatchChange(choice.version, choice.runId);
  };

  // 旧 clearSearch：清空搜索 + 聚焦搜索框（SearchBox 自身清除按钮也会聚焦；空态按钮走这里）
  const handleEmptyClear = (): void => {
    onClearSearch();
    const input = toolbarRef.current?.querySelector<HTMLInputElement>('#comps-search');
    input?.focus();
  };

  // 概览条（旧 renderOverview：loading / error / 无 meta 时隐藏）
  const parts: ReactNode[] = [];
  const tags: ReactNode[] = [];
  if (!loading && !error && meta) {
    const info = overviewInfo(meta, cache);
    if (info.gameCount !== null) {
      parts.push(
        <>
          样本对局 <strong>{int(info.gameCount)}</strong>
        </>,
      );
    }
    if (info.updatedAt) {
      parts.push(
        <>
          数据更新于 <span title={info.updatedAt}>{formatDateTime(info.updatedAt)}</span>
        </>,
      );
    }
    if (info.artifactVersion) {
      parts.push(<span className="muted">数据版本 {info.artifactVersion}</span>);
    }
    if (info.newPatchAnalyzing) {
      tags.push(<span className="tag tag-warn">新补丁分析中</span>);
    }
    if (info.fromCache) {
      tags.push(<span className="tag tag-warn">当前为离线缓存回退</span>);
    }
  }
  const overviewHidden = parts.length === 0 && tags.length === 0;

  const all = comps;
  // 纹章开关为客户端过滤：只在取消勾选时剔除含纹章装备的阵容，不影响后端查询。
  const emblemVisible = useMemo(() => filterCompsByEmblem(all, includeEmblem), [all, includeEmblem]);
  const hiddenByEmblem = all.length - emblemVisible.length;
  const { rawQuery, q } = normalizeSearch(searchQuery);
  const filtered = useMemo(() => filterComps(emblemVisible, searchQuery), [emblemVisible, searchQuery]);
  const groups = useMemo(() => groupComps(filtered), [filtered]);
  // 英雄列表静默预热完成后缓存写入时间戳变化：传给 CompCard 作为 memo 依赖，刷新技能 tooltip。
  const dataRevision = dataCache.getChampions(filters.region)?.fetchedAt ?? 0;

  let body: ReactNode;
  if (loading) {
    body = <StateBlock kind="loading" loadingText="正在加载阵容数据…" skeletonCount={3} />;
  } else if (error) {
    body = (
      <StateBlock kind="error" title="加载阵容失败" description={error} actionLabel="重试" onAction={onRetry} />
    );
  } else if (!all.length) {
    body = (
      <StateBlock
        kind="empty"
        title="暂无阵容数据"
        description="当前筛选条件下 op.gg 未返回阵容，试试切换段位、时间窗、区域或补丁版本。"
        actionLabel="重新加载"
        onAction={onRetry}
      />
    );
  } else if (!emblemVisible.length) {
    body = (
      <StateBlock
        kind="empty"
        title="已隐藏含纹章的阵容"
        description="当前列表的阵容都带有纹章装备；重新勾选「纹章」即可查看。"
        actionLabel="显示纹章阵容"
        onAction={() => onIncludeEmblemChange(true)}
      />
    );
  } else if (!filtered.length) {
    body = (
      <StateBlock
        kind="empty"
        title="没有匹配的阵容"
        description={`没有找到与「${rawQuery}」相关的阵容、英雄或羁绊。`}
        actionLabel="清空搜索"
        onAction={handleEmptyClear}
      />
    );
  } else {
    body = (
      <>
        <div className="list-summary muted">
          {q ? (
            <>
              筛选出 <strong>{filtered.length}</strong> / {emblemVisible.length} 个阵容 · 关键词「{rawQuery}」
            </>
          ) : (
            <>
              共 <strong>{emblemVisible.length}</strong> 个阵容 · 按 Tier 分组
            </>
          )}
          {hiddenByEmblem > 0 ? <> · 已隐藏 {hiddenByEmblem} 个带纹章阵容</> : null}
        </div>
        {groups.map((group) => (
          <section className="tier-group" data-tier={group.key} key={group.key}>
            <div className={`tier-group-head ${group.cls}`}>
              <span className={`tier-badge ${group.cls}`}>{tierGroupBadgeText(group.key)}</span>
              <span className="tier-group-title">{tierGroupTitle(group.label)}</span>
              <span className="tier-group-count">{group.comps.length} 个</span>
            </div>
            <div className="tier-group-list">
              {group.comps.map((comp) => (
                <CompCard
                  key={comp.id}
                  comp={comp}
                  isFavorite={isFavorite(comp.id)}
                  favoriteBusy={favoriteBusyIds.has(comp.id)}
                  inCompare={inCompare(comp.id)}
                  onOpen={onOpen}
                  onToggleFavorite={onToggleFavorite}
                  onToggleCompare={onToggleCompare}
                  dataRevision={dataRevision}
                />
              ))}
            </div>
          </section>
        ))}
      </>
    );
  }

  return (
    <>
      <div className="comps-toolbar" ref={toolbarRef}>
        <div className="filter-bar">
          <SelectField
            ariaLabel="段位"
            value={filters.tier}
            options={TIER_OPTIONS}
            onChange={(value) => onFilterChange('tier', value)}
          />
          <SelectField
            ariaLabel="时间窗"
            value={filters.window}
            options={WINDOW_OPTIONS}
            onChange={(value) => onFilterChange('window', value)}
          />
          <SelectField
            ariaLabel="区域"
            value={filters.region}
            options={REGION_OPTIONS}
            onChange={(value) => onFilterChange('region', value)}
          />
          <SelectField
            ariaLabel="补丁版本"
            value={patchValue}
            options={patchOptions}
            onChange={handlePatchChange}
          />
        </div>
        <div className="comps-search-row">
          <SearchBox
            id="comps-search"
            value={searchInput}
            onChange={onSearchInput}
            onClear={onClearSearch}
            placeholder="搜索阵容名、英雄或羁绊…"
            ariaLabel="搜索阵容"
          />
          <Button className="comps-search-btn" onClick={onApplySearch}>
            搜索
          </Button>
          <label
            className="comps-emblem-check"
            title={includeEmblem ? '取消勾选后隐藏含纹章装备的阵容' : '当前已隐藏含纹章装备的阵容'}
          >
            <input
              type="checkbox"
              checked={includeEmblem}
              onChange={(event) => onIncludeEmblemChange(event.target.checked)}
            />
            <span>纹章</span>
          </label>
        </div>
        <PageOverview parts={parts} tags={tags} hidden={overviewHidden} />
      </div>
      <PageScroll ref={scrollRef}>
        <div className="comps-content" id="comps-content">
          {body}
        </div>
      </PageScroll>
    </>
  );
}
