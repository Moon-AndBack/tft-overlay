import type { ReactNode } from 'react';

export interface StatTile {
  label: ReactNode;
  value: ReactNode;
  title?: string;
}

export interface StatsGridProps {
  tiles: readonly StatTile[];
  className?: string;
}

/** 数据格网格：.stat-grid > .stat-tile（.stat-value + .stat-label）。 */
export function StatsGrid({ tiles, className }: StatsGridProps) {
  const list = Array.isArray(tiles) ? tiles : [];
  return (
    <div className={['stat-grid', className].filter(Boolean).join(' ')}>
      {list.map((tile, index) => (
        <div className="stat-tile" title={tile.title} key={index}>
          <span className="stat-value">{tile.value}</span>
          <span className="stat-label">{tile.label}</span>
        </div>
      ))}
    </div>
  );
}
