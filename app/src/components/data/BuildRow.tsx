import type { CSSProperties } from 'react';
import type { ItemBuild, ItemBuildItem } from '../../types';
import { asNumber, clamp, fixed, int, pct } from '../../lib/format';
import { SafeImg } from '../ui/SafeImg';

type BuildBarStyle = CSSProperties & { '--bar-pct'?: string };

export interface BuildRowProps {
  build: ItemBuild;
}

function itemName(ref: Partial<ItemBuildItem> | null | undefined): string {
  return (typeof ref?.name === 'string' && ref.name.trim()) || '装备';
}

/** 出装 / 单件装备统计行（对齐旧 champions.buildRowHtml）：装备图标+名、5 项指标、占比条（--bar-pct）。 */
export function BuildRow({ build }: BuildRowProps) {
  const b: Partial<ItemBuild> = build && typeof build === 'object' ? build : {};
  const itemCount = asNumber(b.itemCount, 0);
  const total = asNumber(b.totalChampionCount, 0);
  const ratio = total > 0 ? itemCount / total : null;
  const ratioText = ratio === null ? '—' : pct(ratio, 1);
  const barPct = ratio === null ? 0 : clamp(ratio * 100, 0, 100);
  const fillStyle: BuildBarStyle = { '--bar-pct': `${barPct.toFixed(1)}%` };
  const items: ItemBuildItem[] = Array.isArray(b.items) ? b.items : [];
  const metrics = [
    { label: '场次', value: int(itemCount), title: '该组合样本对局数（itemCount）' },
    { label: '占比', value: ratioText, title: 'itemCount / totalChampionCount' },
    { label: '吃鸡率', value: pct(b.winRate), title: '吃鸡率（winRate）' },
    { label: '前四率', value: pct(b.top4Rate), title: '前四率（top4Rate）' },
    { label: '平均名次', value: fixed(b.avgPlacement, 2), title: '平均名次（越低越好）' },
  ];

  return (
    <div className="build-row">
      <div className="build-row-main">
        {items.length ? (
          items.map((ref, index) => {
            const name = itemName(ref);
            return (
              <span className="build-item" title={name} key={`${ref?.key || 'item'}-${index}`}>
                <SafeImg src={ref?.imageUrl} alt={name} className="item-icon" />
                <span className="build-item-name">{name}</span>
              </span>
            );
          })
        ) : (
          <span className="muted">装备未知</span>
        )}
      </div>
      <div className="build-row-metrics">
        {metrics.map((metric) => (
          <span className="build-metric" title={metric.title} key={metric.label}>
            <span className="build-metric-label">{metric.label}</span>
            <strong>{metric.value}</strong>
          </span>
        ))}
      </div>
      <div className="build-bar" aria-hidden="true">
        <span className="build-bar-fill" style={fillStyle} />
      </div>
    </div>
  );
}
