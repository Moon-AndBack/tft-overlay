import { memo, useMemo } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { Comp, Trait, Unit } from '../../types';
import { asArray, asNumber, asText, starText } from '../../lib/format';
import { compStatTiles } from '../../lib/compModel';
import { fitCompsForChampion } from '../../lib/fitComps';
import type { FitCompEntry, FitHit } from '../../lib/fitComps';
import { groupUnitsByRole, tierKey } from '../../lib/tier';
import { unlockOf } from '../../lib/unlock';
import { dataCache } from '../../lib/dataCache';
import { appendChampionAbility } from '../../lib/tooltip';
import { Button, SectionTitle, StateBlock, Tag } from '../../components/ui';
import { CompTags, StatsGrid, TierBadge, TraitChip, UnitAvatar, UnlockNote } from '../../components/data';
import { isRecord } from './championLogic';

export interface ChampionFitSectionProps {
  championKey: string;
  loading: boolean;
  error: string | null;
  /** 适配阵容列表（comps 数组）；尚未拿到响应时为 null */
  comps: readonly unknown[] | null;
  /** 当前展开摘要的阵容 id（提升到详情视图，详情刷新后仍保留展开态） */
  expandedFitId: string | null;
  onToggleFit: (compId: string) => void;
  onRetryFit: () => void;
  onGoComps: (compName: string) => void;
}

/** 展开摘要里的单位 chip（主力/灵活位）。 */
function FitUnitChip({ unit }: { unit: Unit }) {
  if (!unit || typeof unit !== 'object') return null;
  const name = asText(unit.name) || '未知';
  const items = asArray<unknown>(unit.items)
    .map((item) => asText(isRecord(item) ? item.name : undefined))
    .filter(Boolean);
  const subParts = [starText(unit.star)];
  const cost = Math.round(asNumber(unit.cost, 0));
  if (cost > 0) subParts.push(`${cost} 费`);
  const unlock = unlockOf(unit, undefined, dataCache.lookupChampion);
  const unlockJoin = unlock.join('；');
  const baseTip =
    name +
    (unit.isCore ? ' · 核心' : '') +
    ' · ' +
    subParts.join(' · ') +
    (items.length ? ' · 装备：' + items.join('、') : '') +
    (unlock.length ? ' · 解锁：' + unlockJoin : '');
  const tip = appendChampionAbility(baseTip, unit.key);
  const classes = ['fit-unit-chip', unit.isCore ? 'is-core' : '', unlock.length ? 'is-unlock' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} title={tip}>
      <UnitAvatar unit={unit} size="sm" showStar={false} showCore={!!unit.isCore} />
      <span className="fit-unit-text">
        <span className="fit-unit-name">{name}</span>
        <span className="fit-unit-sub">
          {subParts.join(' · ')}
          {items.length ? ` · ${items.join(' + ')}` : ''}
        </span>
        {unlock.length ? <UnlockNote unlock={unlock} variant="compact" /> : null}
      </span>
    </span>
  );
}

/** 展开的阵容摘要：羁绊 / 主力棋子（按角色分组）/ 灵活位。 */
function FitCompExtra({ comp }: { comp: Partial<Comp> }) {
  const units = asArray<Unit>(comp.units);
  const flex = asArray<Unit>(comp.flexUnits);
  const traits = asArray<Trait>(comp.traits);
  const groups = groupUnitsByRole<Unit>(units);

  return (
    <div className="fit-comp-extra">
      {traits.length ? (
        <div className="fit-extra-block">
          <div className="fit-extra-title">羁绊</div>
          <div className="trait-list">
            {traits.map((trait, index) => (
              <TraitChip key={index} trait={trait} />
            ))}
          </div>
        </div>
      ) : null}
      {units.length ? (
        <div className="fit-extra-block">
          <div className="fit-extra-title">
            主力棋子 <span className="muted">{units.length} 个</span>
          </div>
          {groups.map((group) => (
            <div className="fit-unit-group" key={group.key}>
              <span className={`role-pill role-${group.key}`}>{group.label}</span>
              <div className="fit-unit-list">
                {group.units.map((unit, index) => (
                  <FitUnitChip key={index} unit={unit} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {flex.length ? (
        <div className="fit-extra-block">
          <div className="fit-extra-title">
            灵活位 <span className="muted">{flex.length} 个</span>
          </div>
          <div className="fit-unit-list">
            {flex.map((unit, index) => (
              <FitUnitChip key={index} unit={unit} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface FitCompCardProps {
  entry: FitCompEntry;
  expanded: boolean;
  onToggle: (compId: string) => void;
  onGoComps: (compName: string) => void;
}

/** 适配阵容卡片：Tier / 阵容名 / 标签 / 统计 / 命中单位；点击或 Enter/Space 展开摘要。 */
const FitCompCard = memo(function FitCompCard({
  entry,
  expanded,
  onToggle,
  onGoComps,
}: FitCompCardProps) {
  const comp: Partial<Comp> = entry.comp && typeof entry.comp === 'object' ? entry.comp : {};
  const hits = asArray<FitHit>(entry.hits);
  const id = asText(comp.id);
  const name = asText(comp.name) || '未命名阵容';
  const tierCls = tierKey(comp.tier) || 'none';
  const handleToggle = () => onToggle(id);
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    handleToggle();
  };
  const handleGoComps = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onGoComps(name);
  };

  return (
    <article
      className={`fit-comp-card tier-edge-${tierCls}${expanded ? ' is-expanded' : ''}`}
      data-comp-id={id}
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      aria-label={`${name}，点击${expanded ? '收起' : '展开'}阵容摘要`}
      onClick={handleToggle}
      onKeyDown={handleKeyDown}
    >
      <div className="fit-comp-head">
        <TierBadge tier={comp.tier} size="md" />
        <div className="fit-comp-title">
          <h4 className="fit-comp-name">{name}</h4>
          <div className="comp-tags">
            <CompTags comp={comp} />
          </div>
        </div>
        <span className="fit-comp-caret" aria-hidden="true">
          {expanded ? '▴' : '▾'}
        </span>
      </div>
      <StatsGrid tiles={compStatTiles(comp.stats)} className="stat-grid-card" />
      <div className="fit-hits">
        {hits.map((hit, index) => {
          const unit = hit.unit;
          if (!unit || typeof unit !== 'object') return null;
          const unitName = asText(unit.name) || '未知';
          const cost = Math.round(asNumber(unit.cost, 0));
          const unlock = unlockOf(unit, undefined, dataCache.lookupChampion);
          const unlockJoin = unlock.join('；');
          return (
            <span
              key={`${asText(unit.key) || 'hit'}-${index}`}
              className={`fit-hit${unlock.length ? ' is-unlock' : ''}`}
              title={unlock.length ? appendChampionAbility(`${unitName} · 解锁：${unlockJoin}`, unit.key) : undefined}
            >
              <UnitAvatar unit={unit} size="sm" showStar showCore={!!unit.isCore} />
              <span className="fit-hit-info">
                <span className="fit-hit-name">{unitName}</span>
                <span className="fit-hit-tags">
                  {unit.isCore ? <Tag variant="core">核心</Tag> : null}
                  {hit.isFlex ? <Tag>灵活位</Tag> : <Tag variant="standard">主力</Tag>}
                  {cost > 0 ? <Tag variant="cost">{cost} 费</Tag> : null}
                  {unlock.length ? <Tag variant="unlock">解锁</Tag> : null}
                </span>
                {unlock.length ? <UnlockNote unlock={unlock} variant="compact" /> : null}
              </span>
            </span>
          );
        })}
      </div>
      {expanded ? <FitCompExtra comp={comp} /> : null}
      <div className="fit-comp-foot">
        <span className="muted">点击{expanded ? '收起' : '展开'}摘要</span>
        <Button size="xs" data-comp-name={name} onClick={handleGoComps}>
          在阵容页查看
        </Button>
      </div>
    </article>
  );
});

/** 英雄详情「适配阵容」区块：本地反查（含灵活位）→ 卡片列表；loading / error 重试 / empty 三态。 */
export function ChampionFitSection({
  championKey,
  loading,
  error,
  comps,
  expandedFitId,
  onToggleFit,
  onRetryFit,
  onGoComps,
}: ChampionFitSectionProps) {
  const ready = !loading && !error && comps !== null;
  const entries = useMemo(
    () => (ready ? fitCompsForChampion(comps ?? [], championKey) : []),
    [ready, comps, championKey],
  );
  const metaText = ready ? `${entries.length} 个阵容` : '阵容反查';

  let body;
  if (loading) {
    body = <StateBlock kind="loading" loadingText="正在加载阵容列表…" />;
  } else if (error) {
    body = (
      <StateBlock
        kind="error"
        inline
        title="加载阵容列表失败"
        description={error}
        actionLabel="重试"
        onAction={onRetryFit}
      />
    );
  } else if (comps === null) {
    body = <StateBlock kind="loading" loadingText="正在加载阵容列表…" />;
  } else if (!entries.length) {
    body = (
      <StateBlock
        kind="empty"
        inline
        title="暂无适配阵容"
        description="当前段位 / 时间窗的阵容列表中没有包含该英雄的阵容（含灵活位）。"
      />
    );
  } else {
    body = (
      <div className="fit-comp-list">
        {entries.map((entry, index) => {
          const id = asText(entry.comp && entry.comp.id);
          const expanded = expandedFitId === id && id !== '';
          return (
            <FitCompCard
              key={id || `fit-${index}`}
              entry={entry}
              expanded={expanded}
              onToggle={onToggleFit}
              onGoComps={onGoComps}
            />
          );
        })}
      </div>
    );
  }

  return (
    <section className="detail-section card-soft champ-fit-section" id="champ-fit-section">
      <SectionTitle title="适配阵容" meta={metaText} />
      <div id="champ-fit-body">{body}</div>
    </section>
  );
}
