import type { CompArtifact } from '../../../types';
import { SectionTitle, SafeImg } from '../../../components/ui';
import { UnitAvatar } from '../../../components/data';
import { fmtCount, fmtDelta, fmtPercent, fmtPlacement, hasList, itemName, unitName } from '../detailLogic';

export interface ArtifactsSectionProps {
  artifacts?: CompArtifact[];
}

export function ArtifactsSection({ artifacts }: ArtifactsSectionProps) {
  if (!hasList(artifacts)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="阵容神器" meta={`${artifacts.length} 件`} />
      <div className="comp-artifact-list">
        {artifacts.map((entry, index) => {
          const name = itemName(entry.item);
          const holder = entry.unit ? unitName(entry.unit) : null;
          const holdRate = fmtPercent(entry.holdRate);
          const count = fmtCount(entry.count);
          const avg = fmtPlacement(entry.avgPlacement);
          const delta = fmtDelta(entry.delta);
          const necessity = fmtPercent(entry.necessity);
          return (
            <div key={`${entry.item?.key || 'artifact'}-${index}`} className="comp-artifact-row">
              <div className="comp-artifact-main">
                <SafeImg src={entry.item?.imageUrl} alt={name} className="comp-item-icon" />
                <div className="comp-artifact-text">
                  <div className="comp-artifact-name">{name}</div>
                  {holder ? (
                    <div className="comp-artifact-holder muted">
                      {entry.unit ? <UnitAvatar unit={entry.unit} size="sm" showStar={false} showCore={false} /> : null}
                      <span>推荐持有：{holder}</span>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="comp-artifact-stats">
                {delta ? <span className="comp-stat-pill">名次Δ {delta}</span> : null}
                {holdRate ? <span className="comp-stat-pill">持有率 {holdRate}</span> : null}
                {necessity ? <span className="comp-stat-pill">必要度 {necessity}</span> : null}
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
