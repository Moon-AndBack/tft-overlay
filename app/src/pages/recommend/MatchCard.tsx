/**
 * C 子标签 · 阵容匹配卡片：匹配度 / 权重 / 核心命中 / 统计 / roster，
 * 点击或 Enter/Space 展开阵容摘要（羁绊 / 主力 / 灵活位 / 装备），并支持跳转阵容页。
 */
import { memo } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import type { Comp, ItemRef, Trait, Unit } from '../../types';
import { asArray, asText, pct, starText } from '../../lib/format';
import { tierKey } from '../../lib/tier';
import { compStatTiles } from '../../lib/compModel';
import { dataCache } from '../../lib/dataCache';
import { unlockOf } from '../../lib/unlock';
import { appendChampionAbility } from '../../lib/tooltip';
import { Button, SafeImg, Tag } from '../../components/ui';
import { StatsGrid, TierBadge, TraitChip, UnitAvatar, UnlockNote } from '../../components/data';
import { rosterHitCount, weightText } from './matchLogic';
import type { MatchResult, RosterUnit } from './matchLogic';

type MatchBarStyle = CSSProperties & { '--bar-pct'?: string };

export interface MatchCardProps {
  result: MatchResult;
  expanded: boolean;
  onToggle: (compId: string) => void;
  onGoComps: (compName: string) => void;
}

function SummaryUnit({ unit: rawUnit }: { unit: Unit }) {
  const unit = (rawUnit && typeof rawUnit === 'object' ? rawUnit : {}) as Unit;
  const name = asText(unit.name) || '未知';
  const items = asArray<ItemRef>(unit.items);
  const unlock = unlockOf(unit, undefined, dataCache.lookupChampion);
  return (
    <div
      className={['rec-summary-unit', unit.isCore ? 'is-core' : '', unlock.length ? 'is-unlock' : '']
        .filter(Boolean)
        .join(' ')}
    >
      <UnitAvatar unit={unit} size="sm" showStar={false} showCore={!!unit.isCore} />
      <div className="rec-summary-unit-info">
        <div className="rec-summary-unit-name">
          {name}
          {unit.isCore ? (
            <>
              {' '}
              <Tag variant="core">核心</Tag>
            </>
          ) : null}{' '}
          <span className="rec-summary-star">{starText(unit.star)}</span>
        </div>
        {unlock.length ? <UnlockNote unlock={unlock} variant="compact" /> : null}
        {items.length ? (
          <div className="rec-summary-items">
            {items.map((it, index) => {
              const iname = asText(it?.name) || '装备';
              return (
                <span className="rec-summary-item" key={`${asText(it?.key) || 'item'}-${index}`}>
                  <SafeImg src={it?.imageUrl} alt={iname} className="item-icon" />
                  <span>{iname}</span>
                </span>
              );
            })}
          </div>
        ) : (
          <div className="rec-summary-items muted">无推荐装备</div>
        )}
      </div>
    </div>
  );
}

function CompSummaryExtra({ comp }: { comp: Comp }) {
  const traits = asArray<Trait>(comp?.traits);
  const units = asArray<Unit>(comp?.units);
  const flex = asArray<Unit>(comp?.flexUnits);
  return (
    <div className="rec-match-extra">
      {traits.length ? (
        <div className="trait-list rec-summary-traits">
          {traits.map((t, index) => (
            <TraitChip trait={t} key={`${asText(t?.key) || 'trait'}-${index}`} />
          ))}
        </div>
      ) : null}
      {units.length ? (
        <>
          <div className="rec-summary-title muted">主力棋子 · {units.length} 个</div>
          <div className="rec-summary-units">
            {units.map((u, index) => (
              <SummaryUnit unit={u} key={`${asText(u?.key) || 'unit'}-${index}`} />
            ))}
          </div>
        </>
      ) : null}
      {flex.length ? (
        <>
          <div className="rec-summary-title muted">灵活位 · {flex.length} 个</div>
          <div className="rec-summary-units">
            {flex.map((u, index) => (
              <SummaryUnit unit={u} key={`flex-${asText(u?.key) || 'unit'}-${index}`} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function RosterChip({ item }: { item: RosterUnit }) {
  const u = (item.unit && typeof item.unit === 'object' ? item.unit : {}) as Unit;
  const uname = asText(u.name) || '未知';
  const unlock = unlockOf(u, undefined, dataCache.lookupChampion);
  const baseTip =
    uname +
    (item.core ? ' · 核心' : '') +
    (item.isFlex ? ' · 灵活位' : '') +
    ' · ' +
    (item.hit ? '已拥有（命中）' : '缺少') +
    ' · 权重 ' +
    weightText(item.weight) +
    (unlock.length ? ` · 解锁：${unlock.join('；')}` : '');
  const tip = appendChampionAbility(baseTip, u.key);
  return (
    <span
      className={[
        'rec-roster-unit',
        item.hit ? 'is-hit' : 'is-missing',
        item.isFlex ? 'is-flex' : '',
        item.core ? 'is-core' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      title={tip}
    >
      <UnitAvatar unit={u} size="sm" showStar={false} showCore={!!item.core} />
      <span className="rec-roster-name">{uname}</span>
      <span className="rec-roster-flag" aria-hidden="true">
        {item.hit ? '✓' : '缺'}
      </span>
    </span>
  );
}

export const MatchCard = memo(function MatchCard({
  result,
  expanded,
  onToggle,
  onGoComps,
}: MatchCardProps) {
  const c = (result.comp && typeof result.comp === 'object' ? result.comp : {}) as Comp;
  const id = asText(c.id);
  const name = asText(c.name) || '未命名阵容';
  const tierK = tierKey(c.tier);
  const ratioPct = Math.min(100, Math.max(0, result.ratio * 100));
  const roster = asArray<RosterUnit>(result.roster);
  const hitCount = rosterHitCount(roster);
  const barStyle: MatchBarStyle = { '--bar-pct': `${ratioPct.toFixed(1)}%` };

  const toggle = (): void => {
    if (id) onToggle(id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    toggle();
  };
  const handleGoComps = (event: MouseEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    onGoComps(name);
  };

  return (
    <article
      className={['rec-match-card', `tier-edge-${tierK || 'none'}`, expanded ? 'is-expanded' : '']
        .filter(Boolean)
        .join(' ')}
      data-comp-id={id}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      aria-label={`${name}，匹配度 ${pct(result.ratio, 0)}，点击${expanded ? '收起' : '展开'}阵容摘要`}
      onClick={toggle}
      onKeyDown={handleKeyDown}
    >
      <div className="rec-match-head">
        <TierBadge tier={c.tier} size="md" />
        <div className="rec-match-title">
          <h4 className="rec-match-name">{name}</h4>
          <div className="rec-match-sub muted">
            命中 {weightText(result.matchedWeight)}/{weightText(result.totalWeight)} 权重 · 核心{' '}
            {result.coreMatched}/{result.coreTotal} · 单位 {hitCount}/{roster.length}
          </div>
        </div>
        <div className="rec-match-score">
          <strong>{pct(result.ratio, 0)}</strong>
          <span className="muted">匹配度</span>
        </div>
      </div>
      <div className="rec-match-bar" aria-hidden="true">
        <span className="rec-match-bar-fill" style={barStyle} />
      </div>
      <StatsGrid tiles={compStatTiles(c.stats)} className="stat-grid-card" />
      <div className="rec-roster">
        {roster.map((r, index) => (
          <RosterChip item={r} key={`${r.key}-${index}`} />
        ))}
      </div>
      {expanded ? <CompSummaryExtra comp={c} /> : null}
      <div className="rec-match-foot">
        <span className="muted">点击{expanded ? '收起' : '展开'}阵容摘要</span>
        <Button size="xs" data-comp-name={name} onClick={handleGoComps}>
          在阵容页查看
        </Button>
      </div>
    </article>
  );
});
