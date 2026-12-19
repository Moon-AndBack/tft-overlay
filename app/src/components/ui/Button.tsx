import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger-ghost';
export type ButtonSize = 'xs' | 'sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** 视觉变体：default=.btn / primary=.btn-primary / ghost=.btn-ghost / danger-ghost=.btn-danger-ghost */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** 选中态（追加 is-active，并设置 aria-pressed） */
  active?: boolean;
}

/** 通用按钮：复用旧 .btn 类组合；默认 type="button"。 */
export function Button({
  variant = 'default',
  size,
  active = false,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [
    'btn',
    variant !== 'default' ? `btn-${variant}` : '',
    size ? `btn-${size}` : '',
    active ? 'is-active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      {...rest}
      className={classes}
      aria-pressed={rest['aria-pressed'] ?? (active ? true : undefined)}
    />
  );
}
