import type { ButtonHTMLAttributes } from 'react';

export type IconButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 必填可访问名称：作为 aria-label 与默认 title */
  label: string;
  active?: boolean;
  busy?: boolean;
  size?: IconButtonSize;
}

/** 图标按钮：复用 .icon-btn；active → is-active + aria-pressed，busy → is-busy + aria-busy。 */
export function IconButton({
  label,
  active,
  busy = false,
  size = 'md',
  className,
  type = 'button',
  title,
  ...rest
}: IconButtonProps) {
  const classes = [
    'icon-btn',
    size !== 'md' ? `icon-btn-${size}` : '',
    active ? 'is-active' : '',
    busy ? 'is-busy' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const ariaLabel = rest['aria-label'] ?? label;
  return (
    <button
      {...rest}
      type={type}
      className={classes}
      aria-label={ariaLabel}
      aria-pressed={active}
      aria-busy={busy ? true : undefined}
      title={title ?? label}
    />
  );
}
