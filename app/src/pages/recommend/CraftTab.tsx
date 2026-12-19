/**
 * A 子标签「散件合成」：散件网格累计、已选 chips、实时可合成成装列表。
 */
import type { Item } from '../../types';
import { asText } from '../../lib/format';
import type { ItemDetailMapResult } from '../../state/hooks/useItemDetail';
import { Button, SafeImg, SectionTitle, StateBlock } from '../../components/ui';
import { activeCraftComponents, countOf, craftableFromCounts } from './craftLogic';
import type { CraftCounts, ItemUsage, NormalizedItemsGuide } from './craftLogic';
import { CraftResultCard } from './CraftResultCard';

export interface CraftTabProps {
  items: NormalizedItemsGuide;
  itemsLoading: boolean;
  itemsError: string | null;
  compsLoading: boolean;
  compsError: string | null;
  itemUsageIndex: ReadonlyMap<string, ItemUsage[]>;
  counts: CraftCounts;
  onIncrement: (key: string) => void;
  onDecrement: (key: string) => void;
  onRemove: (key: string) => void;
  onClear: () => void;
  onRetry: () => void;
  itemDetailMap: ItemDetailMapResult;
}

function selectedOf(comps: { comp: Item; count: number }[]): number {
  return comps.reduce((sum, entry) => sum + entry.count, 0);
}

export function CraftTab({
  items,
  itemsLoading,
  itemsError,
  compsLoading,
  compsError,
  itemUsageIndex,
  counts,
  onIncrement,
  onDecrement,
  onRemove,
  onClear,
  onRetry,
  itemDetailMap,
}: CraftTabProps) {
  if (itemsLoading || compsLoading) {
    return <StateBlock kind="loading" loadingText="正在加载装备与阵容数据…" skeletonCount={2} />;
  }
  if (itemsError || compsError) {
    const msgs: string[] = [];
    if (itemsError) msgs.push(`装备图鉴：${itemsError}`);
    if (compsError) msgs.push(`阵容列表：${compsError}`);
    return (
      <StateBlock
        kind="error"
        title="加载搭配推荐数据失败"
        description={msgs.join('；')}
        actionLabel="重试"
        onAction={onRetry}
      />
    );
  }
  if (!items.items.length) {
    return (
      <StateBlock
        kind="empty"
        title="暂无装备数据"
        description="装备图鉴为空，无法计算搭配推荐。"
        actionLabel="重新加载"
        onAction={onRetry}
      />
    );
  }

  const components = items.components;
  const activeComps = activeCraftComponents(components, counts);
  const totalPieces = selectedOf(activeComps);
  const craftable: Item[] = totalPieces > 0 ? craftableFromCounts(items.finished, counts) : [];

  return (
    <>
      <section className="card rec-craft-picker">
        <SectionTitle title="你已有的基础散件" meta="点击累计数量（0 / 1 / 2+）" />
        <div className="rec-comp-grid">
          {components.length ? (
            components.map((c, index) => {
              const key = asText(c?.key);
              const name = asText(c?.name) || '散件';
              const n = countOf(counts, key);
              return (
                <button
                  key={key || `comp-${index}`}
                  type="button"
                  className={['rec-comp-tile', n > 0 ? 'is-active' : ''].filter(Boolean).join(' ')}
                  data-key={key}
                  title={`点击 +1（当前 ${n} 件）：${name}`}
                  onClick={() => onIncrement(key)}
                >
                  <SafeImg src={c?.imageUrl} alt={name} className="rec-comp-icon" />
                  <span className="rec-comp-name">{name}</span>
                  {n > 0 ? (
                    <span className="rec-comp-count" aria-label={`已选 ${n} 件`}>
                      ×{n}
                    </span>
                  ) : null}
                </button>
              );
            })
          ) : (
            <div className="muted">暂无基础散件数据</div>
          )}
        </div>
        {activeComps.length ? (
          <div className="rec-craft-selected">
            <div className="rec-craft-chips">
              {activeComps.map(({ comp: c, count }) => {
                const key = asText(c?.key);
                const name = asText(c?.name) || '散件';
                return (
                  <span className="rec-craft-chip" key={key}>
                    <SafeImg src={c?.imageUrl} alt={name} className="item-icon" />
                    <span className="rec-craft-chip-name">{name}</span>
                    <strong>×{count}</strong>
                    <button
                      type="button"
                      className="rec-chip-minus"
                      aria-label={`减少 ${name}`}
                      title="减少 1 件"
                      onClick={() => onDecrement(key)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      className="rec-chip-remove"
                      aria-label={`移除 ${name}`}
                      title="全部移除"
                      onClick={() => onRemove(key)}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
            <div className="rec-craft-summary-row">
              <span className="muted">
                已选散件 <strong>{totalPieces}</strong> 件
              </span>
              <Button variant="ghost" size="xs" onClick={onClear}>
                清空
              </Button>
            </div>
          </div>
        ) : null}
      </section>
      <div className="rec-craft-results">
        {totalPieces <= 0 ? (
          <StateBlock
            kind="empty"
            inline
            className="rec-craft-empty"
            title="先点选你已有的基础散件"
            description="同一散件可多次点击累计数量（如 2 把暴风大剑）；系统会实时列出可合成的成装，并给出适配英雄与阵容。"
          />
        ) : !craftable.length ? (
          <StateBlock
            kind="empty"
            inline
            title={totalPieces === 1 ? '已选 1 件散件，还差 1 件即可凑成成装' : '当前散件组合暂无可合成的成装'}
            description={
              totalPieces === 1
                ? '再点选另一件基础散件（或同一散件再点一次凑双同件配方），即可查看可合成成装与适配英雄/阵容。'
                : '可能缺少配套散件或数量不足，可调整已选散件后再试。'
            }
          />
        ) : (
          <>
            <div className="rec-craft-result-head muted">
              可合成 <strong>{craftable.length}</strong> 件成装 · 按已选散件数量实时计算
            </div>
            <div className="rec-craft-list">
              {craftable.map((item, index) => (
                <CraftResultCard
                  key={`${asText(item?.key) || 'item'}-${index}`}
                  item={item}
                  itemUsageIndex={itemUsageIndex}
                  entry={itemDetailMap.getEntry(asText(item?.key))}
                  onToggleDetail={itemDetailMap.toggle}
                  onToggleMoreDetail={itemDetailMap.toggleMore}
                  onRetryDetail={itemDetailMap.retry}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
