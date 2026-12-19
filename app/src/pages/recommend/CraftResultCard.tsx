/**
 * A 子标签 · 可合成成装卡片：配方、推荐文案、适配阵容 Top 4 与底部 op.gg 适配英雄入口。
 */
import { Fragment, memo } from 'react';
import type { Item } from '../../types';
import { asArray, asText, asNumber, starText } from '../../lib/format';
import { dataCache } from '../../lib/dataCache';
import { unlockOf } from '../../lib/unlock';
import type { ItemDetailEntry } from '../../state/hooks/useItemDetail';
import { SafeImg, Tag } from '../../components/ui';
import { TierBadge, UnitAvatar, UnlockNote } from '../../components/data';
import { buildAdaptations, craftAdviceText } from './craftLogic';
import type { AdaptationEntry, ItemUsage } from './craftLogic';
import { CraftChampionsPanel } from './CraftChampionsPanel';

const ADAPT_TOP_N = 4;

export interface CraftResultCardProps {
  item: Item;
  itemUsageIndex: ReadonlyMap<string, ItemUsage[]>;
  /** 该装备的 op.gg 详情展开状态（来自 useItemDetailMap.entries，引用在未变化时稳定） */
  entry: ItemDetailEntry | null;
  onToggleDetail: (key: string) => void;
  onToggleMoreDetail: (key: string) => void;
  onRetryDetail: (key: string) => void;
}

function AdaptationRow({ entry }: { entry: AdaptationEntry }) {
  const comp = entry.comp || ({} as AdaptationEntry['comp']);
  const compName = asText(comp.name) || '未命名阵容';
  return (
    <div className="rec-adapt-row">
      <TierBadge tier={comp.tier} size="sm" />
      <div className="rec-adapt-main">
        <div className="rec-adapt-comp">
          <span className="rec-adapt-comp-name">{compName}</span>
          <span className="rec-adapt-uses" title="该装备在阵容中的出现次数">
            ×{asNumber(entry.uses, 0)}
          </span>
        </div>
        <div className="rec-adapt-units">
          {entry.units.map((ue, index) => {
            const u = ue.unit && typeof ue.unit === 'object' ? ue.unit : ({} as AdaptationEntry['units'][number]['unit']);
            const uname = asText(u.name) || '未知';
            const unlock = unlockOf(u, undefined, dataCache.lookupChampion);
            const roleTag = ue.isFlex ? (
              <Tag>灵活位</Tag>
            ) : u.isCore ? (
              <Tag variant="core">核心</Tag>
            ) : (
              <Tag variant="standard">主力</Tag>
            );
            return (
              <span
                className={['rec-adapt-unit', unlock.length ? 'is-unlock' : ''].filter(Boolean).join(' ')}
                key={`${asText(u.key) || asText(u.name) || 'unit'}-${index}`}
              >
                <UnitAvatar unit={u} size="sm" showStar showCore={!!u.isCore} />
                <span className="rec-adapt-unit-text">
                  <span className="rec-adapt-unit-name">{uname}</span>
                  <span className="rec-adapt-unit-tags">
                    {roleTag}
                    <Tag>{starText(u.star)}</Tag>
                    {unlock.length ? <Tag variant="unlock">解锁</Tag> : null}
                  </span>
                  {unlock.length ? <UnlockNote unlock={unlock} variant="compact" /> : null}
                </span>
                {ue.count > 1 ? <span className="rec-adapt-count">×{ue.count}</span> : null}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const CraftResultCard = memo(function CraftResultCard({
  item,
  itemUsageIndex,
  entry,
  onToggleDetail,
  onToggleMoreDetail,
  onRetryDetail,
}: CraftResultCardProps) {
  const itemKey = asText(item?.key);
  const name = asText(item?.name) || '装备';
  const refs = asArray<Item['components'][number]>(item?.components);
  const compNames = refs
    .map((c) => asText(c?.name))
    .filter(Boolean)
    .join(' + ');
  const adapt = buildAdaptations(itemKey, itemUsageIndex);
  const advice = craftAdviceText(item, adapt);
  const entries = adapt.entries;
  const shownEntries = entries.slice(0, ADAPT_TOP_N);

  return (
    <article className="card-soft rec-craft-card">
      <div className="rec-craft-card-head">
        <SafeImg src={item?.imageUrl} alt={name} className="rec-craft-icon" />
        <div className="rec-craft-card-title">
          <h4 className="rec-craft-name">{name}</h4>
          {compNames ? (
            <div className="rec-craft-recipe">
              <span className="item-mini-row">
                {refs.map((c, index) => {
                  const cn = asText(c?.name) || '散件';
                  const key = asText(c?.key) || `comp-${index}`;
                  return (
                    <Fragment key={`${key}-${index}`}>
                      {index > 0 ? (
                        <span className="recipe-plus" aria-hidden="true">
                          +
                        </span>
                      ) : null}
                      <SafeImg src={c?.imageUrl} alt={cn} className="item-mini-icon" />
                    </Fragment>
                  );
                })}
              </span>
              <span className="rec-craft-recipe-names">{compNames}</span>
            </div>
          ) : null}
        </div>
      </div>
      <div className="rec-advice">{advice}</div>
      {!entries.length ? (
        <div className="rec-adapt-empty muted">当前阵容数据中暂无单位使用该装备。</div>
      ) : (
        <>
          <div className="rec-adapt-list">
            {shownEntries.map((e, index) => (
              <AdaptationRow entry={e} key={`${asText(e.comp?.id) || 'comp'}-${index}`} />
            ))}
          </div>
          {entries.length > shownEntries.length ? (
            <div className="rec-adapt-more muted">
              另有 {entries.length - shownEntries.length} 个阵容使用该装备（按 Tier 与出现次数排序）
            </div>
          ) : null}
        </>
      )}
      <CraftChampionsPanel
        itemKey={itemKey}
        entry={entry}
        onToggle={onToggleDetail}
        onToggleMore={onToggleMoreDetail}
        onRetry={onRetryDetail}
      />
    </article>
  );
});
