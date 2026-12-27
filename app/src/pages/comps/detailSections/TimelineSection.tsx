import type { CompTimeline } from '../../../types';
import { SectionTitle, Tag } from '../../../components/ui';
import { UnitAvatar } from '../../../components/data';
import { fmtCount, fmtPercent, hasList, unitName } from '../detailLogic';

export interface TimelineSectionProps {
  timeline?: CompTimeline;
}

export function TimelineSection({ timeline }: TimelineSectionProps) {
  const levels = timeline?.levels;
  if (!timeline?.available || !hasList(levels)) return null;
  const meta = timeline.count ? `${levels.length} 个阶段 · 样本 ${fmtCount(timeline.count) ?? timeline.count}` : `${levels.length} 个阶段`;
  return (
    <section className="detail-section card-soft">
      <SectionTitle title="过渡" meta={meta} />
      <div className="comp-timeline-list">
        {levels.map((level, index) => {
          const stage = level.stage || `Lv.${level.level}`;
          const count = fmtCount(level.count);
          const rolls = typeof level.averageRolls === 'number' && Number.isFinite(level.averageRolls)
            ? level.averageRolls.toFixed(1)
            : null;
          const winRate = fmtPercent(level.roundWinRate);
          const units = Array.isArray(level.units) ? level.units : [];
          return (
            <div key={`${level.level}-${stage}-${index}`} className="comp-timeline-row">
              <div className="comp-timeline-head">
                <div className="comp-timeline-stage">
                  <Tag variant="level">{stage}</Tag>
                  <span className="muted">等级 {level.level}</span>
                </div>
                <div className="comp-timeline-stats">
                  {count ? <span className="comp-stat-pill">局数 {count}</span> : null}
                  {rolls ? <span className="comp-stat-pill">平均刷新 {rolls}</span> : null}
                  {winRate ? <span className="comp-stat-pill">回合胜率 {winRate}</span> : null}
                </div>
              </div>
              {hasList(units) ? (
                <div className="comp-timeline-units">
                  {units.map((entry, idx) => {
                    const rate = fmtPercent(entry.appearanceRate);
                    return (
                      <span
                        key={`${entry.unit?.key || 'unit'}-${idx}`}
                        className="comp-timeline-unit"
                        title={rate ? `${unitName(entry.unit)} · 出现率 ${rate}` : unitName(entry.unit)}
                      >
                        <UnitAvatar unit={entry.unit} size="sm" showStar={false} showCore={false} />
                        <span className="comp-timeline-unit-name">{unitName(entry.unit)}</span>
                        {rate ? <span className="comp-timeline-unit-rate">{rate}</span> : null}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <div className="muted">暂无单位数据</div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
