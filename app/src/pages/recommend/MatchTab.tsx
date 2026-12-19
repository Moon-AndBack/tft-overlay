/**
 * C 子标签「阵容匹配」：HeroPicker 勾选已有英雄 + 已选 chips + 匹配结果 Top 10。
 */
import { useMemo } from 'react';
import type { Champion, Comp } from '../../types';
import { StateBlock, SectionTitle } from '../../components/ui';
import { HeroPicker } from '../../components/data';
import { MatchChosen } from './MatchChosen';
import { MatchCard } from './MatchCard';
import {
  COST_FILTER_PLUS,
  countHiddenSelected,
  filterChampionsByCost,
  topMatchComps,
  MATCH_TOP_N,
} from './matchLogic';

/** 费用筛选 chips：1–5 费 + 「5费+」（多选，空选即「全部」）。 */
const COST_CHOICES = [1, 2, 3, 4, 5] as const;

export interface MatchTabProps {
  champs: Champion[];
  champsLoading: boolean;
  champsError: string | null;
  comps: Comp[];
  compsLoading: boolean;
  compsError: string | null;
  selectedKeys: string[];
  expandedId: string | null;
  query: string;
  onQueryChange: (value: string) => void;
  onToggleHero: (key: string) => void;
  onClearHeroes: () => void;
  onToggleComp: (compId: string) => void;
  onGoComps: (compName: string) => void;
  onRetry: () => void;
  /** 已选费用集合（空 = 不过滤）。 */
  costs: readonly number[];
  /** 传 'all'（清空）、'1'..'5' 或 '5+'（切换，'5+' 匹配 6 费及以上）。 */
  onToggleCost: (raw: string) => void;
}

export function MatchTab({
  champs,
  champsLoading,
  champsError,
  comps,
  compsLoading,
  compsError,
  selectedKeys,
  expandedId,
  query,
  onQueryChange,
  onToggleHero,
  onClearHeroes,
  onToggleComp,
  onGoComps,
  onRetry,
  costs,
  onToggleCost,
}: MatchTabProps) {
  // 匹配结果只依赖英雄池与已选英雄：搜索词 / 费用筛选等无关状态更新时保持引用稳定，避免全部 MatchCard 重渲染。
  const results = useMemo(
    () => topMatchComps(comps, selectedKeys, MATCH_TOP_N),
    [comps, selectedKeys],
  );

  if (champsLoading || compsLoading) {
    return <StateBlock kind="loading" loadingText="正在加载英雄与阵容数据…" skeletonCount={2} />;
  }
  if (champsError || compsError) {
    const msgs: string[] = [];
    if (champsError) msgs.push(`英雄列表：${champsError}`);
    if (compsError) msgs.push(`阵容列表：${compsError}`);
    return (
      <StateBlock
        kind="error"
        title="加载匹配数据失败"
        description={msgs.join('；')}
        actionLabel="重试"
        onAction={onRetry}
      />
    );
  }
  if (!champs.length) {
    return (
      <StateBlock
        kind="empty"
        title="暂无英雄数据"
        description="op.gg 未返回英雄列表。"
        actionLabel="重新加载"
        onAction={onRetry}
      />
    );
  }
  if (!comps.length) {
    return (
      <StateBlock
        kind="empty"
        title="暂无阵容数据"
        description="当前段位 / 时间窗下没有阵容，无法计算匹配度。"
        actionLabel="重新加载"
        onAction={onRetry}
      />
    );
  }

  // 费用筛选只影响可选英雄列表的展示；已选英雄与匹配结果始终按 selectedKeys 计算。
  const visibleChamps = filterChampionsByCost(champs, costs);
  const hiddenSelected = countHiddenSelected(champs, selectedKeys, costs);
  const allCostsActive = costs.length === 0;
  const plusCostActive = costs.includes(COST_FILTER_PLUS);

  return (
    <>
      <section className="card rec-picker-card">
        <SectionTitle title="勾选你已有的英雄" meta={`已选 ${selectedKeys.length} 个`} />
        <div className="rec-cost-filter" role="group" aria-label="按费用筛选英雄">
          <button
            type="button"
            className={`cost-chip${allCostsActive ? ' is-active' : ''}`}
            aria-pressed={allCostsActive}
            onClick={() => onToggleCost('all')}
          >
            全部
          </button>
          {COST_CHOICES.map((cost) => {
            const active = costs.includes(cost);
            return (
              <button
                key={cost}
                type="button"
                className={`cost-chip cost-${cost}${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onToggleCost(String(cost))}
              >
                {cost} 费
              </button>
            );
          })}
          <button
            type="button"
            className={`cost-chip cost-plus${plusCostActive ? ' is-active' : ''}`}
            aria-pressed={plusCostActive}
            onClick={() => onToggleCost('5+')}
          >
            5费+
          </button>
          <span className="rec-cost-count muted" aria-live="polite">
            {visibleChamps.length} / {champs.length} 个英雄
          </span>
        </div>
        {hiddenSelected > 0 ? (
          <div className="rec-cost-note muted">
            已选中有 {hiddenSelected} 个英雄不在当前费用筛选内，仍会参与匹配
          </div>
        ) : null}
        {!allCostsActive && !visibleChamps.length ? (
          <div className="rec-cost-note muted">当前费用筛选下没有可选英雄，试试其他费用。</div>
        ) : null}
        <HeroPicker
          heroes={visibleChamps}
          query={query}
          onQueryChange={onQueryChange}
          placeholder="搜索英雄名或羁绊…"
          inputId="rec-match-search"
          ariaLabel="搜索英雄"
          selectedKeys={selectedKeys}
          onPick={onToggleHero}
        />
        <div className="rec-chosen" id="rec-match-chosen">
          <MatchChosen selectedKeys={selectedKeys} champs={champs} onRemove={onToggleHero} onClear={onClearHeroes} />
        </div>
      </section>
      <div className="rec-match-results" id="rec-match-results">
        {!selectedKeys.length ? (
          <StateBlock
            kind="empty"
            inline
            title="选择你已有的英雄来匹配阵容"
            description="匹配度按单位权重计算：核心单位 2 分、其他主力 1 分、灵活位 0.5 分；命中权重 ÷ 总权重即为匹配度，按匹配度排序展示 Top 10。"
          />
        ) : !results.length ? (
          <StateBlock
            kind="empty"
            title="没有匹配的阵容"
            description="当前阵容列表中没有包含已选英雄的阵容，试试取消部分英雄或稍后刷新。"
          />
        ) : (
          <>
            <div className="list-summary muted">
              命中 <strong>{results.length}</strong> 个阵容 · 按匹配度排序 Top {results.length}（点击卡片展开阵容摘要）
            </div>
            <div className="rec-match-list">
              {results.map((r, index) => {
                const id = typeof r.comp?.id === 'string' ? r.comp.id : String(r.comp?.id ?? '');
                return (
                  <MatchCard
                    key={id || `match-${index}`}
                    result={r}
                    expanded={!!id && expandedId === id}
                    onToggle={onToggleComp}
                    onGoComps={onGoComps}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>
    </>
  );
}
