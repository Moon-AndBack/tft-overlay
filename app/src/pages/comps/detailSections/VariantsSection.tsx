import type { CompVariant, Unit } from '../../../types';
import { SectionTitle, Tag } from '../../../components/ui';
import { UnitAvatar } from '../../../components/data';
import { fmtCount, fmtPercent, fmtPlacement, hasList, unitName } from '../detailLogic';

function VariantUnits({ units, label }: { units: Unit[]; label: string }) {
  if (!hasList(units)) return null;
  return (
    <div className="comp-variant-units-block">
      <div className="comp-variant-units-label muted">{label}</div>
      <div className="comp-variant-units">
        {units.map((unit, index) => (
          <span key={`${unit?.key || 'unit'}-${index}`} className="comp-variant-unit" title={unitName(unit)}>
            <UnitAvatar unit={unit} size="sm" showStar showCore />
            <span className="comp-variant-unit-name">{unitName(unit)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function VariantCard({ variant, index }: { variant: CompVariant; index: number }) {
  const title = variant.label || variant.role || (index === 0 ? '基础阵容' : `变体 ${index + 1}`);
  const share = fmtPercent(variant.share);
  const count = fmtCount(variant.count);
  const avg = fmtPlacement(variant.avgPlacement);
  const level = typeof variant.level === 'number' && Number.isFinite(variant.level) ? Math.round(variant.level) : null;
  const units = Array.isArray(variant.units) ? variant.units : [];
  const added = Array.isArray(variant.addedUnits) ? variant.addedUnits : [];
  const removed = Array.isArray(variant.removedUnits) ? variant.removedUnits : [];

  return (
    <div className="comp-variant-card">
      <div className="comp-variant-head">
        <div className="comp-variant-title-wrap">
          <span className="comp-variant-title">{title}</span>
          {level !== null ? <Tag variant="level">Lv.{level}</Tag> : null}
          {variant.stage ? <span className="muted comp-variant-stage">{variant.stage}</span> : null}
        </div>
        <div className="comp-variant-stats">
          {share ? <span className="comp-stat-pill" title="占比">占比 {share}</span> : null}
          {count ? <span className="comp-stat-pill" title="局数">局数 {count}</span> : null}
          {avg ? <span className="comp-stat-pill" title="平均名次">均名 {avg}</span> : null}
        </div>
      </div>
      {hasList(units) ? (
        <div className="comp-variant-units">
          {units.map((unit, idx) => (
            <span key={`${unit?.key || 'unit'}-${idx}`} className="comp-variant-unit" title={unitName(unit)}>
              <UnitAvatar unit={unit} size="sm" showStar showCore />
              <span className="comp-variant-unit-name">{unitName(unit)}</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="muted comp-variant-empty-units">暂无单位数据</div>
      )}
      <VariantUnits units={added} label="新增单位" />
      <VariantUnits units={removed} label="移除单位" />
    </div>
  );
}

export interface VariantsSectionProps {
  variants?: CompVariant[];
}

export function VariantsSection({ variants }: VariantsSectionProps) {
  if (!hasList(variants)) return null;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="最终阵容变体" meta={`${variants.length} 个`} />
      <div className="comp-variant-list">
        {variants.map((variant, index) => (
          <VariantCard key={variant.id || `variant-${index}`} variant={variant} index={index} />
        ))}
      </div>
    </section>
  );
}
