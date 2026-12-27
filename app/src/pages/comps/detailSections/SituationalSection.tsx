import type { CompSituationalUnit } from '../../../types';
import { SectionTitle } from '../../../components/ui';
import { UnitAvatar } from '../../../components/data';
import { fmtCount, fmtPercent, fmtPlacement, hasList, unitName } from '../detailLogic';

export interface SituationalSectionProps {
  units?: CompSituationalUnit[];
}

export function SituationalSection({ units }: SituationalSectionProps) {
  if (!hasList(units)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="视情况选择" meta={`${units.length} 个`} />
      <div className="comp-situational-list">
        {units.map((entry, index) => {
          const name = unitName(entry.unit);
          const share = fmtPercent(entry.share);
          const count = fmtCount(entry.count);
          const avg = fmtPlacement(entry.avgPlacement);
          return (
            <div key={`${entry.unit?.key || 'unit'}-${index}`} className="comp-situational-row">
              <div className="comp-situational-unit">
                <UnitAvatar unit={entry.unit} size="sm" showStar showCore />
                <span className="comp-situational-name">{name}</span>
              </div>
              <div className="comp-situational-stats">
                {share ? <span className="comp-stat-pill">占比 {share}</span> : null}
                {count ? <span className="comp-stat-pill">局数 {count}</span> : null}
                {avg ? <span className="comp-stat-pill">均名 {avg}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
