import type { ReactNode } from 'react';
import type { Comp, Trait, Unit } from '../../types';
import { asText } from '../../lib/format';
import { UnitAvatar } from '../../components/data/UnitAvatar';
import { TierBadge } from '../../components/data/TierBadge';
import { TraitChip } from '../../components/data/TraitChip';
import { buildCompareModel, compareStatRows, compareTraitKey, compareUnitKey } from './compareLogic';

export interface CompareTableProps {
  comps: readonly Comp[];
  onRemove: (id: string) => void;
}

function traitChipKey(trait: Trait, index: number): string {
  return `${compareTraitKey(trait) || 'trait'}-${index}`;
}

/** 并排对比表（对齐旧 compareTableHtml）：选择 2–3 个阵容时展示数值行、羁绊差异与主力英雄。 */
export function CompareTable({ comps, onRemove }: CompareTableProps) {
  const list = Array.isArray(comps) ? comps : [];
  const n = list.length;
  const model = buildCompareModel(list);
  const statRows = list.map((comp) => compareStatRows(comp));
  const statLabels = statRows.length ? statRows[0].map((row) => row.label) : [];

  const headCells = list.map((comp, index) => {
    const id = asText(comp.id);
    return (
      <th scope="col" key={`${id || 'col'}-${index}`}>
        <div className="cmp-col-head">
          <TierBadge tier={comp.tier} size="sm" />
          <span className="cmp-col-name" title={asText(comp.name)}>
            {asText(comp.name) || '未命名阵容'}
          </span>
          <button
            type="button"
            className="cmp-remove"
            data-comp-id={id}
            title="移出对比"
            aria-label="移出对比"
            onClick={() => onRemove(id)}
          >
            ×
          </button>
        </div>
      </th>
    );
  });

  const traitChips = (traits: readonly Trait[]): ReactNode =>
    traits.map((trait, index) => <TraitChip key={traitChipKey(trait, index)} trait={trait} />);

  const heroCells = list.map((comp, index) => {
    const units: Unit[] = Array.isArray(comp.units) ? comp.units : [];
    const shown = units.slice(0, 10);
    const more = units.length - shown.length;
    return (
      <td key={`heroes-${asText(comp.id)}-${index}`}>
        <div className="cmp-heroes">
          {shown.map((unit, unitIndex) => {
            const key = compareUnitKey(unit);
            return (
              <UnitAvatar
                key={`${key || 'unit'}-${unitIndex}`}
                unit={unit}
                size="sm"
                showStar
                showCore
                shared={!!key && model.sharedHeroes.has(key)}
              />
            );
          })}
          {more > 0 ? (
            <span className="unit-more" title={`还有 ${more} 个英雄未显示`}>
              +{more}
            </span>
          ) : null}
        </div>
        <div className="cmp-hero-count muted">{units.length} 个英雄</div>
      </td>
    );
  });

  return (
    <div className="compare-table-card card">
      <div className="compare-table-scroll">
        <table className="compare-table">
          <thead>
            <tr>
              <th scope="col" className="cmp-label-col">
                指标
              </th>
              {headCells}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Tier</th>
              {list.map((comp, index) => (
                <td key={`tier-${asText(comp.id)}-${index}`}>
                  <TierBadge tier={comp.tier} size="sm" />
                </td>
              ))}
            </tr>
            {statLabels.map((label, rowIndex) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {list.map((comp, index) => (
                  <td key={`${label}-${asText(comp.id)}-${index}`}>
                    {statRows[index]?.[rowIndex]?.value ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="cmp-section-row">
              <td colSpan={n + 1}>羁绊差异</td>
            </tr>
            <tr>
              <th scope="row">共同羁绊</th>
              <td colSpan={n} className="cmp-common-cell">
                <div className="trait-list">
                  {model.common.length ? (
                    model.common.map((item, index) => (
                      <TraitChip
                        key={`common-${traitChipKey(item.trait, index)}`}
                        trait={item.trait}
                        countText={item.countText}
                      />
                    ))
                  ) : (
                    <span className="muted">无共同羁绊</span>
                  )}
                </div>
              </td>
            </tr>
            <tr>
              <th scope="row">独有羁绊</th>
              {list.map((comp, index) => {
                const uniqueTraits = model.uniques[index] ?? [];
                const partialTraits = model.partials[index] ?? [];
                return (
                  <td key={`traits-${asText(comp.id)}-${index}`}>
                    <div className="cmp-trait-cell">
                      {uniqueTraits.length ? (
                        <div className="trait-list">{traitChips(uniqueTraits)}</div>
                      ) : (
                        <span className="muted">无独有羁绊</span>
                      )}
                      {partialTraits.length ? (
                        <>
                          <div className="cmp-partial-label muted">部分共有</div>
                          <div className="cmp-partial-chips">{traitChips(partialTraits)}</div>
                        </>
                      ) : null}
                    </div>
                  </td>
                );
              })}
            </tr>
            <tr className="cmp-section-row">
              <td colSpan={n + 1}>
                主力英雄对比 <span className="cmp-legend muted">蓝圈 = 共同主力</span>
              </td>
            </tr>
            <tr>
              <th scope="row">主力英雄</th>
              {heroCells}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
