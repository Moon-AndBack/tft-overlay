import type { CompCoreComponent } from '../../../types';
import { SectionTitle, SafeImg } from '../../../components/ui';
import { hasList, itemName } from '../detailLogic';

export interface CoreComponentsSectionProps {
  components?: CompCoreComponent[];
}

export function CoreComponentsSection({ components }: CoreComponentsSectionProps) {
  if (!hasList(components)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="核心基础装备" meta={`${components.length} 种`} />
      <div className="comp-core-components">
        {components.map((entry, index) => {
          const name = itemName(entry.item);
          const copies = Number.isFinite(entry.copies) ? Math.max(0, Math.round(entry.copies)) : null;
          return (
            <div key={`${entry.item?.key || 'item'}-${index}`} className="comp-core-component" title={name}>
              <div className="comp-core-component-icon-wrap">
                <SafeImg src={entry.item?.imageUrl} alt={name} className="comp-item-icon" />
                {copies !== null ? <span className="comp-core-component-count">x{copies}</span> : null}
              </div>
              <span className="comp-core-component-name">{name}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
