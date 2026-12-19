/**
 * 搭配推荐页（recommend）：壳 + 跨 tab 会话状态编排。
 * 固定头部 rec-top（2 个子标签 + 提示）+ PageScroll > #rec-body；
 * 切 tab 滚动归零；craftCounts / 匹配选择与展开状态均保存在本组件（切 tab 不丢）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PageParams } from '../../shell/nav';
import { PageScroll } from '../../shell/PageScroll';
import { Segmented } from '../../components/ui';
import type { SegmentItem } from '../../components/ui';
import { useShell } from '../../state/shell/ShellProvider';
import { useToast } from '../../state/toast/ToastProvider';
import { useItemDetailMap } from '../../state/hooks/useItemDetail';
import { asText } from '../../lib/format';
import { isRecommendTab, useRecommendData } from './useRecommendData';
import type { RecommendTab } from './useRecommendData';
import { useCraftCounts } from './useCraftCounts';
import { toggleCostFilter } from './matchLogic';
import { CraftTab } from './CraftTab';
import { MatchTab } from './MatchTab';

export const RECOMMEND_TAB_HINTS: Readonly<Record<RecommendTab, string>> = {
  craft: '散件 → 成装：搭配推荐',
  match: '按已有英雄匹配阵容',
};

export const RECOMMEND_TABS: readonly SegmentItem[] = [
  { key: 'craft', label: '散件合成', title: RECOMMEND_TAB_HINTS.craft },
  { key: 'match', label: '阵容匹配', title: RECOMMEND_TAB_HINTS.match },
];

function nestedTab(source: Record<string, unknown>): unknown {
  const nested = source.recommend;
  if (nested && typeof nested === 'object') {
    return (nested as Record<string, unknown>).tab;
  }
  return undefined;
}

/**
 * 初始子标签解析：同时兼容新壳 params.recommend.tab 与旧版扁平 params.tab；非法/缺失回退 craft。
 */
export function resolveInitialRecommendTab(...sources: unknown[]): RecommendTab {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    const record = source as Record<string, unknown>;
    const nested = nestedTab(record);
    if (isRecommendTab(nested)) return nested;
    if (isRecommendTab(record.tab)) return record.tab;
  }
  return 'craft';
}

export function RecommendPage({ params }: { params: PageParams }) {
  const shell = useShell();
  const toast = useToast();
  const [tab, setTab] = useState<RecommendTab>(() => resolveInitialRecommendTab(shell.params, params));
  const scrollRef = useRef<HTMLDivElement>(null);

  // 跨 tab 状态
  const [matchQuery, setMatchQuery] = useState('');
  const [matchSelected, setMatchSelected] = useState<string[]>([]);
  const [matchExpandedId, setMatchExpandedId] = useState<string | null>(null);
  const [matchCosts, setMatchCosts] = useState<number[]>([]);
  const craft = useCraftCounts();

  const data = useRecommendData({ tab });
  // 搭配推荐页的适配英雄固定按全部段位查询（对应 op.gg 装备详情页无参默认 ALL）；region 取筛选快照。
  const itemDetailMap = useItemDetailMap(data.filters.region, 'ALL');

  // 装备图鉴刷新/加载成功后裁剪已不存在的散件 key（对齐旧 applyItems）
  const validComponentKeys = useMemo(() => {
    const set = new Set<string>();
    for (const c of data.items.components) {
      const key = asText(c?.key);
      if (key) set.add(key);
    }
    return set;
  }, [data.items.components]);
  useEffect(() => {
    if (data.itemsLoaded) craft.prune(validComponentKeys);
  }, [data.itemsLoaded, validComponentKeys, craft.prune]);

  const handleTabChange = useCallback(
    (key: string): void => {
      if (!isRecommendTab(key) || key === tab) return;
      setTab(key);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    },
    [tab],
  );

  const handleToggleMatchHero = useCallback((key: string): void => {
    const target = asText(key);
    if (!target) return;
    setMatchSelected((prev) => (prev.includes(target) ? prev.filter((k) => k !== target) : [...prev, target]));
  }, []);

  const handleClearMatchHeroes = useCallback((): void => {
    setMatchSelected([]);
    setMatchExpandedId(null);
  }, []);

  const handleToggleMatchCost = useCallback((raw: string): void => {
    setMatchCosts((prev) => toggleCostFilter(prev, raw));
  }, []);

  const handleToggleMatchComp = useCallback((compId: string): void => {
    const id = asText(compId);
    if (!id) return;
    setMatchExpandedId((prev) => (prev === id ? null : id));
  }, []);

  const handleGoComps = useCallback(
    (compName: string): void => {
      const name = asText(compName);
      shell.navigate('comps');
      if (name) {
        toast(`已打开阵容页，可在搜索框输入「${name}」查看该阵容`, 'info', 3200);
      }
    },
    [shell, toast],
  );

  return (
    <div className="page rec-page">
      <div className="rec-top">
        <Segmented
          items={RECOMMEND_TABS}
          value={tab}
          onChange={handleTabChange}
          ariaLabel="搭配推荐子功能"
          className="rec-tabs"
        />
        <div className="rec-tab-hint muted">{RECOMMEND_TAB_HINTS[tab]}</div>
      </div>
      <PageScroll ref={scrollRef}>
        <div id="rec-body" className="rec-body">
          {tab === 'craft' ? (
            <CraftTab
              items={data.items}
              itemsLoading={data.itemsLoading}
              itemsError={data.itemsError}
              compsLoading={data.compsLoading}
              compsError={data.compsError}
              itemUsageIndex={data.itemUsageIndex}
              counts={craft.counts}
              onIncrement={craft.increment}
              onDecrement={craft.decrement}
              onRemove={craft.remove}
              onClear={craft.clear}
              onRetry={() => {
                void data.retryCraft();
              }}
              itemDetailMap={itemDetailMap}
            />
          ) : (
            <MatchTab
              champs={data.champs}
              champsLoading={data.champsLoading}
              champsError={data.champsError}
              comps={data.comps}
              compsLoading={data.compsLoading}
              compsError={data.compsError}
              selectedKeys={matchSelected}
              expandedId={matchExpandedId}
              query={matchQuery}
              onQueryChange={setMatchQuery}
              onToggleHero={handleToggleMatchHero}
              onClearHeroes={handleClearMatchHeroes}
              onToggleComp={handleToggleMatchComp}
              onGoComps={handleGoComps}
              costs={matchCosts}
              onToggleCost={handleToggleMatchCost}
              onRetry={() => {
                void data.retryMatch();
              }}
            />
          )}
        </div>
      </PageScroll>
    </div>
  );
}
