import type { CompEmblem } from '../../../types';
import { SectionTitle, SafeImg } from '../../../components/ui';
import { fmtCount, fmtDelta, fmtPercent, fmtPlacement, hasList, itemName } from '../detailLogic';

export interface EmblemsSectionProps {
  emblems?: CompEmblem[];
}

export function EmblemsSection({ emblems }: EmblemsSectionProps) {
  if (!hasList(emblems)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="阵容纹章" meta={`${emblems.length} 条`} />
      <div className="comp-emblem-list">
        {emblems.map((emblem, index) => {
          const items = Array.isArray(emblem.items) ? emblem.items : [];
          const names = items.length ? items.map((it) => itemName(it)).join(' / ') : '未知纹章';
          const share = fmtPercent(emblem.share);
          const count = fmtCount(emblem.count);
          const avg = fmtPlacement(emblem.avgPlacement);
          const delta = fmtDelta(emblem.delta);
          return (
            <div key={`${names}-${index}`} className="comp-emblem-row">
              <div className="comp-emblem-items">
                {items.length ? (
                  items.map((item, idx) => (
                    <span key={`${item?.key || 'item'}-${idx}`} className="comp-emblem-item" title={itemName(item)}>
                      <SafeImg src={item?.imageUrl} alt={itemName(item)} className="comp-item-icon" />
                      <span className="comp-emblem-name">{itemName(item)}</span>
                    </span>
                  ))
                ) : (
                  <span className="comp-emblem-name">{names}</span>
                )}
              </div>
              <div className="comp-emblem-stats">
                {delta ? <span className="comp-stat-pill">名次Δ {delta}</span> : null}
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
