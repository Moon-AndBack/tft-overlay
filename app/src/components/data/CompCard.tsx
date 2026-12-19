import { memo } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { Comp, RequirementBadge, Trait, Unit } from '../../types';
import { asText } from '../../lib/format';
import { tierKey } from '../../lib/tier';
import { compStatTiles } from '../../lib/compModel';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { TierBadge } from './TierBadge';
import { CompTags } from './CompTags';
import { RequirementBadges } from './RequirementBadges';
import { StatsGrid } from './StatsGrid';
import { UnitStrip } from './UnitStrip';
import { TraitChip } from './TraitChip';

export interface CompCardProps {
  comp: Comp;
  isFavorite: boolean;
  favoriteBusy?: boolean;
  inCompare: boolean;
  onOpen: (comp: Comp) => void;
  onToggleFavorite: (comp: Comp) => void;
  onToggleCompare: (comp: Comp) => void;
  /**
   * memo 依赖：英雄列表缓存写入时间戳。英雄数据静默预热完成后变化，
   * 使卡片重渲染并刷新 UnitStrip/UnitAvatar 的技能 tooltip（其余状态更新仍跳过）。
   */
  dataRevision?: number;
}

/** 阵容卡片（对齐旧 comps.compCardHtml）：整卡可点/键盘 Enter·Space 打开详情，收藏/对比按钮阻止冒泡。 */
export const CompCard = memo(function CompCard({
  comp,
  isFavorite,
  favoriteBusy = false,
  inCompare,
  onOpen,
  onToggleFavorite,
  onToggleCompare,
  dataRevision = 0,
}: CompCardProps) {
  // 仅作为 memo 依赖参与浅比较，不参与展示。
  void dataRevision;
  const id = asText(comp.id);
  const name = asText(comp.name) || '未命名阵容';
  const tierK = tierKey(comp.tier);
  const units: Unit[] = Array.isArray(comp.units) ? comp.units : [];
  const traits: Trait[] = Array.isArray(comp.traits) ? comp.traits : [];
  const requirementBadges: RequirementBadge[] = Array.isArray(comp.requirementBadges)
    ? comp.requirementBadges
    : [];

  const openCard = () => onOpen(comp);
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openCard();
  };
  const handleFavorite = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onToggleFavorite(comp);
  };
  const handleCompare = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onToggleCompare(comp);
  };

  return (
    <article
      className={`comp-card tier-edge-${tierK || 'none'}`}
      data-comp-id={id}
      role="button"
      tabIndex={0}
      aria-label={`${name}，点击查看详情`}
      onClick={openCard}
      onKeyDown={handleKeyDown}
    >
      <div className="comp-card-head">
        <TierBadge tier={comp.tier} size="md" />
        <div className="comp-card-title">
          <h3 className="comp-name">{name}</h3>
          <div className="comp-tags">
            <CompTags comp={comp} />
          </div>
          <RequirementBadges badges={requirementBadges} />
        </div>
        <div className="comp-card-actions">
          <IconButton
            label={isFavorite ? '取消收藏' : '收藏'}
            title={isFavorite ? '取消收藏' : '收藏阵容'}
            active={isFavorite}
            busy={favoriteBusy}
            className="star-btn"
            onClick={handleFavorite}
          >
            {isFavorite ? '★' : '☆'}
          </IconButton>
          <Button
            size="xs"
            active={inCompare}
            aria-pressed={inCompare}
            className="compare-toggle"
            title={inCompare ? '移出对比篮' : '加入对比篮（最多 3 个）'}
            onClick={handleCompare}
          >
            {inCompare ? '✓ 已选' : '+ 对比'}
          </Button>
        </div>
      </div>
      <StatsGrid tiles={compStatTiles(comp.stats)} className="stat-grid-card" />
      <UnitStrip units={units} limit={8} />
      {traits.length ? (
        <div className="trait-list comp-card-traits">
          {traits.map((trait, index) => (
            <TraitChip key={trait?.key ?? `trait-${index}`} trait={trait} />
          ))}
        </div>
      ) : null}
    </article>
  );
});
