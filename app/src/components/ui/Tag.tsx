import type { ReactNode } from 'react';

export type TagVariant =
  | 'cost'
  | 'level'
  | 'standard'
  | 'reroll'
  | 'rank'
  | 'core'
  | 'role'
  | 'warn'
  | 'diff'
  | 'unlock';

export interface TagProps {
  /** 对应旧 .tag-{variant}；缺省仅 .tag */
  variant?: TagVariant;
  title?: string;
  className?: string;
  children?: ReactNode;
}

/** 小标签：.tag + 可选 .tag-{variant}（另支持 tag-unlock 等旧类名）。 */
export function Tag({ variant, title, className, children }: TagProps) {
  const classes = ['tag', variant ? `tag-${variant}` : '', className].filter(Boolean).join(' ');
  return (
    <span className={classes} title={title}>
      {children}
    </span>
  );
}
