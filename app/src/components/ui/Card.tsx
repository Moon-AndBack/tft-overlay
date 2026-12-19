import type { HTMLAttributes } from 'react';

export type CardElement = 'div' | 'section' | 'article' | 'aside';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** card → .card；soft → .card-soft */
  variant?: 'card' | 'soft';
  className?: string;
  as?: CardElement;
}

/** 卡片容器：复用 .card / .card-soft，可指定语义标签。 */
export function Card({ variant = 'card', className, as = 'div', children, ...rest }: CardProps) {
  const Tag = as;
  const classes = [variant === 'soft' ? 'card-soft' : 'card', className].filter(Boolean).join(' ');
  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
