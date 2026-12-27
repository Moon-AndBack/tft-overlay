import type { CompItemPick, CompItemPriority } from '../../../types';
import { SectionTitle, SafeImg } from '../../../components/ui';
import { UnitAvatar } from '../../../components/data';
import { fmtCount, hasList, pickLabel, pickSubline, unitName } from '../detailLogic';

interface PickGroupProps {
  label: string;
  picks?: CompItemPick[];
}

function PickGroup({ label, picks }: PickGroupProps) {
  if (!hasList(picks)) return null;
  return (
    <div className="comp-item-priority-group">
      <div className="comp-item-priority-group-label muted">{label}</div>
      <div className="comp-item-priority-picks">
        {picks.map((pick, index) => {
          const name = pickLabel(pick);
          const sub = pickSubline(pick);
          return (
            <div key={`${pick.item?.key || name}-${index}`} className="comp-item-pick" title={name}>
              {pick.item?.imageUrl ? (
                <SafeImg src={pick.item.imageUrl} alt={name} className="comp-item-icon" />
              ) : null}
              <div className="comp-item-pick-text">
                <div className="comp-item-pick-name">{name}</div>
                {sub.length ? <div className="comp-item-pick-meta muted">{sub.join(' · ')}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ItemPrioritySectionProps {
  itemPriority?: CompItemPriority[];
}

export function ItemPrioritySection({ itemPriority }: ItemPrioritySectionProps) {
  if (!hasList(itemPriority)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="装备优先级" meta={`${itemPriority.length} 位`} />
      <div className="comp-item-priority-list">
        {itemPriority.map((entry, index) => {
          const name = unitName(entry.unit);
          const count = fmtCount(entry.count);
          return (
            <div key={`${entry.unit?.key || 'unit'}-${index}`} className="comp-item-priority-row">
              <div className="comp-item-priority-unit">
                <UnitAvatar unit={entry.unit} size="sm" showStar showCore />
                <div className="comp-item-priority-unit-meta">
                  <div className="comp-item-priority-unit-name">{name}</div>
                  {count ? <div className="muted">样本 {count}</div> : null}
                </div>
              </div>
              <div className="comp-item-priority-groups">
                <PickGroup label="核心" picks={entry.core} />
                <PickGroup label="重要" picks={entry.important} />
                <PickGroup label="可选" picks={entry.optional} />
                <PickGroup label="神器" picks={entry.artifact} />
                <PickGroup label="光明" picks={entry.radiant} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
