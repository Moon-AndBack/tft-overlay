import type { ReactNode, Ref } from 'react';
import type { ItemStatsResponse, ItemsListMode } from '../../types';
import { asArray, asText, formatDateTime } from '../../lib/format';
import { PageOverview } from '../../components/data';
import { SearchBox, Segmented, SelectField, StateBlock, Tag } from '../../components/ui';
import type { SegmentItem } from '../../components/ui';
import { PageScroll } from '../../shell/PageScroll';
import { TIER_OPTIONS } from '../comps/compOptions';
import type { GuideModel } from './itemCraftLogic';
import type { RankSortDir, RankSortKey } from './itemRankLogic';
import { SynthesisSection } from './SynthesisSection';
import { ItemsGuideList } from './ItemsGuideList';
import { ItemsRankView } from './ItemsRankView';

const VIEW_SWITCH_ITEMS: readonly SegmentItem[] = [
  { key: 'guide', label: '图鉴', title: '装备图鉴（合成速查 + 全部装备）' },
  {
    key: 'rank',
    label: '排行',
    title: '装备排行（成装 / 神器 / 光明装备 / 纹章）',
  },
];

export interface ItemsListViewProps {
  listMode: ItemsListMode;
  /** 本页段位（默认 ALL；排行 / 详情查询与概览共用） */
  tier: string;
  rankCategory: string;
  rankSortKey: RankSortKey;
  rankSortDir: RankSortDir;
  searchInput: string;
  appliedSearch: string;
  selected: readonly string[];
  model: GuideModel;
  guideLoading: boolean;
  guideError: string | null;
  guideReady: boolean;
  statsLoading: boolean;
  statsError: string | null;
  statsData: ItemStatsResponse | null;
  scrollRef: Ref<HTMLDivElement>;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onSwitchListMode: (mode: string) => void;
  onPickComponent: (key: string) => void;
  onClearSelection: () => void;
  onOpenItem: (key: string) => void;
  onSwitchRankCategory: (key: string) => void;
  onChangeRankSort: (key: RankSortKey, dir: RankSortDir) => void;
  onTierChange: (tier: string) => void;
  onRetryGuide: () => void;
  onRetryStats: () => void;
}

interface GuideContentProps {
  model: GuideModel;
  guideLoading: boolean;
  guideError: string | null;
  selected: readonly string[];
  appliedSearch: string;
  onPickComponent: (key: string) => void;
  onClearSelection: () => void;
  onOpenItem: (key: string) => void;
  onClearSearch: () => void;
  onRetryGuide: () => void;
}

function GuideContent({
  model,
  guideLoading,
  guideError,
  selected,
  appliedSearch,
  onPickComponent,
  onClearSelection,
  onOpenItem,
  onClearSearch,
  onRetryGuide,
}: GuideContentProps) {
  if (guideLoading) {
    return <StateBlock kind="loading" loadingText="正在加载装备图鉴…" skeletonCount={3} />;
  }
  if (guideError) {
    return (
      <StateBlock
        kind="error"
        title="加载装备图鉴失败"
        description={guideError}
        actionLabel="重试"
        onAction={onRetryGuide}
      />
    );
  }
  if (!model.items.length) {
    return (
      <StateBlock
        kind="empty"
        title="暂无装备数据"
        description="op.gg 未返回装备图鉴内容，可稍后点击刷新重试。"
        actionLabel="重新加载"
        onAction={onRetryGuide}
      />
    );
  }
  return (
    <>
      <SynthesisSection
        components={model.components}
        selected={selected}
        compIndex={model.compIndex}
        finished={model.finished}
        search={appliedSearch}
        onPick={onPickComponent}
        onOpen={onOpenItem}
        onClear={onClearSelection}
      />
      <ItemsGuideList
        items={model.items}
        search={appliedSearch}
        onClearSearch={onClearSearch}
        onOpen={onOpenItem}
      />
    </>
  );
}

/** 列表视图（图鉴 / 排行共用固定头部工具栏 + 滚动内容区）。 */
export function ItemsListView({
  listMode,
  tier,
  rankCategory,
  rankSortKey,
  rankSortDir,
  searchInput,
  appliedSearch,
  selected,
  model,
  guideLoading,
  guideError,
  guideReady,
  statsLoading,
  statsError,
  statsData,
  scrollRef,
  onSearchChange,
  onClearSearch,
  onSwitchListMode,
  onPickComponent,
  onClearSelection,
  onOpenItem,
  onSwitchRankCategory,
  onChangeRankSort,
  onTierChange,
  onRetryGuide,
  onRetryStats,
}: ItemsListViewProps) {
  let overviewHidden = true;
  let overviewParts: ReactNode[] = [];
  let overviewTags: ReactNode[] = [];

  if (listMode === 'rank') {
    if (!statsLoading && !statsError && statsData) {
      const d = statsData;
      const c = d.cache && typeof d.cache === 'object' ? d.cache : null;
      const parts: ReactNode[] = [
        <>
          排行共 <strong>{asArray(d.items).length}</strong> 件装备
        </>,
      ];
      if (c && c.cachedAt) {
        const at = c.cachedAt;
        parts.push(
          <>
            {c.fromCache ? '离线缓存' : '更新于'}{' '}
            <span title={String(at)}>{formatDateTime(at)}</span>
          </>,
        );
      }
      overviewParts = parts;
      overviewTags = c && c.fromCache ? [<Tag key="cache" variant="warn">当前为离线缓存回退</Tag>] : [];
      overviewHidden = false;
    }
  } else if (!guideLoading && !guideError && guideReady) {
    const m = model.meta;
    const c = model.cache;
    const parts: ReactNode[] = [
      <>
        共 <strong>{asArray(model.items).length}</strong> 件装备
      </>,
      <>
        基础散件 <strong>{model.components.length}</strong> 件
      </>,
    ];
    if (m && m.updatedAt) {
      parts.push(
        <>
          数据更新于 <span title={String(m.updatedAt)}>{formatDateTime(m.updatedAt)}</span>
        </>,
      );
    }
    if (m && m.version) parts.push(<>版本 {asText(m.version)}</>);
    if (m && m.patch && String(m.patch) !== String(m.version || '')) {
      parts.push(<>补丁 {asText(m.patch)}</>);
    }
    overviewParts = parts;
    overviewTags = c && c.fromCache ? [<Tag key="cache" variant="warn">当前为离线缓存回退</Tag>] : [];
    overviewHidden = false;
  }

  return (
    <div className="page items-page">
      <div className="items-toolbar">
        <div className="items-toolbar-row">
          <SearchBox
            id="items-search"
            value={searchInput}
            onChange={onSearchChange}
            onClear={onClearSearch}
            placeholder="搜索装备名称…"
            ariaLabel="搜索装备"
          />
          <SelectField
            ariaLabel="段位"
            value={tier}
            options={TIER_OPTIONS}
            onChange={onTierChange}
            className="items-tier-select"
          />
          <Segmented
            items={VIEW_SWITCH_ITEMS}
            value={listMode}
            onChange={onSwitchListMode}
            ariaLabel="装备视图切换"
            className="items-view-switch"
          />
        </div>
        <PageOverview parts={overviewParts} tags={overviewTags} hidden={overviewHidden} />
      </div>
      <PageScroll ref={scrollRef}>
        <div className="items-content" id="items-content">
          {listMode === 'rank' ? (
            <ItemsRankView
              loading={statsLoading}
              error={statsError}
              data={statsData}
              rankCategory={rankCategory}
              sortKey={rankSortKey}
              sortDir={rankSortDir}
              search={appliedSearch}
              onSwitchCategory={onSwitchRankCategory}
              onChangeSort={onChangeRankSort}
              onOpenItem={onOpenItem}
              onRetry={onRetryStats}
              onClearSearch={onClearSearch}
            />
          ) : (
            <GuideContent
              model={model}
              guideLoading={guideLoading}
              guideError={guideError}
              selected={selected}
              appliedSearch={appliedSearch}
              onPickComponent={onPickComponent}
              onClearSelection={onClearSelection}
              onOpenItem={onOpenItem}
              onClearSearch={onClearSearch}
              onRetryGuide={onRetryGuide}
            />
          )}
        </div>
      </PageScroll>
    </div>
  );
}
