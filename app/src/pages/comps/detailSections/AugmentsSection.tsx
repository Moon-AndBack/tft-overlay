import type { CompRecommendedAugments } from '../../../types';
import { SectionTitle, SafeImg, Tag } from '../../../components/ui';
import { asAugmentLike, fmtCount, fmtDelta, fmtPercent, fmtPlacement, hasAugments } from '../detailLogic';

interface AugmentGroupProps {
  title: string;
  tone: 'silver' | 'gold' | 'prismatic';
  items: unknown[];
}

function AugmentGroup({ title, tone, items }: AugmentGroupProps) {
  const entries = items.map(asAugmentLike).filter((v): v is NonNullable<typeof v> => v !== null);
  if (!entries.length) return null;
  return (
    <div className={`comp-augment-group comp-augment-group-${tone}`}>
      <div className="comp-augment-group-head">
        <Tag className={`comp-augment-tier-tag is-${tone}`}>{title}</Tag>
        <span className="muted">{entries.length} 个</span>
      </div>
      <div className="comp-augment-list">
        {entries.map((aug, index) => {
          const avg = fmtPlacement(aug.avgPlacement);
          const count = fmtCount(aug.count);
          const share = fmtPercent(aug.share);
          const delta = fmtDelta(aug.delta);
          return (
            <div key={`${aug.key}-${index}`} className="comp-augment-card" title={aug.name}>
              <div className="comp-augment-main">
                {aug.imageUrl ? <SafeImg src={aug.imageUrl} alt={aug.name} className="comp-augment-icon" /> : null}
                <div className="comp-augment-text">
                  <div className="comp-augment-name">{aug.name}</div>
                  <div className="comp-augment-stats">
                    {delta ? <span className="comp-stat-pill">名次Δ {delta}</span> : null}
                    {avg ? <span className="comp-stat-pill">均名 {avg}</span> : null}
                    {share ? <span className="comp-stat-pill">占比 {share}</span> : null}
                    {count ? <span className="comp-stat-pill">局数 {count}</span> : null}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface AugmentsSectionProps {
  recommendedAugments?: CompRecommendedAugments;
}

export function AugmentsSection({ recommendedAugments }: AugmentsSectionProps) {
  if (!recommendedAugments || !hasAugments(recommendedAugments)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="推荐强化符文" />
      <div className="comp-augment-groups">
        <AugmentGroup title="银色" tone="silver" items={recommendedAugments.silver} />
        <AugmentGroup title="金色" tone="gold" items={recommendedAugments.gold} />
        <AugmentGroup title="棱彩" tone="prismatic" items={recommendedAugments.prismatic} />
      </div>
    </section>
  );
}
