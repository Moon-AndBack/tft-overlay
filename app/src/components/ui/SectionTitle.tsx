import type { ReactNode } from 'react';

export interface SectionTitleProps {
  title: ReactNode;
  meta?: ReactNode;
  className?: string;
}

/** 区块标题：.section-head > h3.section-title + span.section-meta.muted（meta 为空时不渲染）。 */
export function SectionTitle({ title, meta, className }: SectionTitleProps) {
  const hasMeta = meta !== undefined && meta !== null && meta !== '';
  return (
    <div className={['section-head', className].filter(Boolean).join(' ')}>
      <h3 className="section-title">{title}</h3>
      {hasMeta ? <span className="section-meta muted">{meta}</span> : null}
    </div>
  );
}
