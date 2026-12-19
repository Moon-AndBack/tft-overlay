import type { Comp, RequirementBadge } from '../../types';
import { asText } from '../../lib/format';
import { compStatTiles } from '../../lib/compModel';
import { Card } from '../ui/Card';
import { Tag } from '../ui/Tag';
import { TierBadge } from './TierBadge';
import { CompTags } from './CompTags';
import { RequirementBadges } from './RequirementBadges';
import { StatsGrid } from './StatsGrid';

export interface CompDetailHeroProps {
  comp: Comp;
  className?: string;
}

/** 阵容详情头卡（旧 compDetailHtml hero）：大 Tier 徽章 + 名称 + 标签组（含排名/难度）+ 6 格统计。 */
export function CompDetailHero({ comp, className }: CompDetailHeroProps) {
  const c: Partial<Comp> = comp && typeof comp === 'object' ? comp : {};
  const name = asText(c.name) || '未命名阵容';
  const rankOk = typeof c.rank === 'number' && Number.isFinite(c.rank) && c.rank > 0;
  const hasDifficulty = c.difficulty !== null && c.difficulty !== undefined && Number.isFinite(Number(c.difficulty));
  const requirementBadges: RequirementBadge[] = Array.isArray(c.requirementBadges)
    ? c.requirementBadges
    : [];

  return (
    <Card as="section" className={['detail-hero', className].filter(Boolean).join(' ')}>
      <div className="detail-hero-head">
        <TierBadge tier={c.tier} size="lg" />
        <div className="detail-title-wrap">
          <h2 className="detail-title">{name}</h2>
          <div className="comp-tags">
            <CompTags comp={c} showRank={false} />
            {rankOk ? (
              <Tag variant="rank" title="op.gg 综合排名">
                排名 #{c.rank}
              </Tag>
            ) : null}
            {hasDifficulty ? (
              <Tag variant="diff" title="阵容难度">
                难度 {String(c.difficulty)}
              </Tag>
            ) : null}
          </div>
          <RequirementBadges badges={requirementBadges} />
        </div>
      </div>
      <StatsGrid tiles={compStatTiles(c.stats, { includeScore: true })} className="stat-grid-detail" />
    </Card>
  );
}
