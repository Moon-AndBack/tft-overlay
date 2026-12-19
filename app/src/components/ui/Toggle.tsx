import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ToggleProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onClick' | 'aria-pressed' | 'aria-label' | 'title'> {
  pressed: boolean;
  onPressedChange?: (pressed: boolean) => void;
  /** 可访问名称（同时作为默认 title） */
  label: string;
  title?: string;
  className?: string;
  children?: ReactNode;
}

/** 通用 aria-pressed 切换按钮包装；按下态追加 is-active。 */
export function Toggle({ pressed, onPressedChange, label, title, className, children, ...rest }: ToggleProps) {
  const classes = [className, pressed ? 'is-active' : ''].filter(Boolean).join(' ');
  return (
    <button
      {...rest}
      type="button"
      className={classes || undefined}
      aria-pressed={pressed}
      aria-label={label}
      title={title ?? label}
      onClick={() => onPressedChange?.(!pressed)}
    >
      {children}
    </button>
  );
}
