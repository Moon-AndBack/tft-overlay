import type { ReactNode } from 'react';

export interface SegmentItem {
  key: string;
  label: ReactNode;
  title?: string;
  count?: number;
}

export interface SegmentedProps {
  items: readonly SegmentItem[];
  value: string;
  onChange: (key: string) => void;
  ariaLabel: string;
  className?: string;
}

/** 分段控件：.segmented[role=tablist] + .segment[role=tab][aria-selected] + .segment-count。 */
export function Segmented({ items, value, onChange, ariaLabel, className }: SegmentedProps) {
  return (
    <div className={['segmented', className].filter(Boolean).join(' ')} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            className={['segment', active ? 'is-active' : ''].filter(Boolean).join(' ')}
            aria-selected={active}
            title={item.title}
            onClick={() => onChange(item.key)}
          >
            {item.label}
            {typeof item.count === 'number' ? <span className="segment-count">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
