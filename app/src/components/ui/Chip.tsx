import type { MouseEvent, ReactNode } from 'react';

export interface ChipProps {
  /** 选中态 → is-active */
  active?: boolean;
  /** 可点 chip 的 aria-pressed */
  pressed?: boolean;
  /** 语气类后缀 → chip-{tone} */
  tone?: string;
  className?: string;
  title?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  children?: ReactNode;
}

/** 通用 chip：无 onClick 时渲染静态 span，有 onClick 时渲染 button。 */
export function Chip({ active = false, pressed, tone, className, title, onClick, children }: ChipProps) {
  const classes = ['chip', tone ? `chip-${tone}` : '', active ? 'is-active' : '', className]
    .filter(Boolean)
    .join(' ');
  if (typeof onClick === 'function') {
    return (
      <button type="button" className={classes} title={title} aria-pressed={pressed} onClick={onClick}>
        {children}
      </button>
    );
  }
  return (
    <span className={classes} title={title}>
      {children}
    </span>
  );
}
