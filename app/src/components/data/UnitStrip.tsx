import { UnitAvatar, type UnitLike } from './UnitAvatar';

export interface UnitStripProps {
  units: readonly UnitLike[];
  /** 最多显示头像数，默认 8 */
  limit?: number;
}

/** 阵容卡单位条：头像（UnitAvatar）+ 溢出 +N + 总数“N 个英雄”；无单位时不渲染。 */
export function UnitStrip({ units, limit = 8 }: UnitStripProps) {
  const list = Array.isArray(units) ? units : [];
  if (!list.length) return null;
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 8;
  const shown = list.slice(0, max);
  const more = list.length - shown.length;

  return (
    <div className="unit-strip">
      <div className="unit-strip-avatars">
        {shown.map((unit, index) => (
          <UnitAvatar key={unit?.key ? `${unit.key}-${index}` : `unit-${index}`} unit={unit} size="md" showStar showCore />
        ))}
        {more > 0 ? (
          <span className="unit-more" title={`还有 ${more} 个英雄未显示`}>
            +{more}
          </span>
        ) : null}
      </div>
      <span className="unit-strip-count muted">{list.length} 个英雄</span>
    </div>
  );
}
