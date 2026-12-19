import type { ReactNode } from 'react';
import { Button } from './Button';

export type StateBlockKind = 'loading' | 'error' | 'empty';

export interface StateBlockProps {
  kind: StateBlockKind;
  /** 内联紧凑态 → state-inline */
  inline?: boolean;
  title?: ReactNode;
  description?: ReactNode;
  /** loading 文案，默认“加载中…” */
  loadingText?: string;
  /** loading 时追加的骨架卡数量，默认 0 */
  skeletonCount?: number;
  /** 操作按钮文案；缺省 error=重试 / empty=重新加载 */
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

function SkeletonCard({ index }: { index: number }) {
  return (
    <div className="skeleton-card" aria-hidden="true" data-skeleton-index={index}>
      <div className="skeleton skeleton-line w-60" />
      <div className="skeleton skeleton-line w-40" />
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-line w-80" />
    </div>
  );
}

/** 统一异步三态区块：loading（spinner + 可选骨架卡）/ error / empty。 */
export function StateBlock({
  kind,
  inline = false,
  title,
  description,
  loadingText,
  skeletonCount = 0,
  actionLabel,
  onAction,
  className,
}: StateBlockProps) {
  if (kind === 'loading') {
    const count = Number.isFinite(skeletonCount) ? Math.max(0, Math.floor(skeletonCount)) : 0;
    return (
      <>
        <div className={['loading-state', className].filter(Boolean).join(' ')} role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>{loadingText ?? '加载中…'}</span>
        </div>
        {Array.from({ length: count }, (_, index) => (
          <SkeletonCard key={index} index={index} />
        ))}
      </>
    );
  }

  const isError = kind === 'error';
  const fallbackTitle = isError ? '加载失败' : '暂无数据';
  const shownTitle = title !== undefined && title !== null && title !== '' ? title : fallbackTitle;
  const hasDescription = description !== undefined && description !== null && description !== '';
  const hasAction = typeof onAction === 'function';
  const label = actionLabel ?? (isError ? '重试' : '重新加载');
  const classes = ['state-box', isError ? 'state-error' : 'state-empty', inline ? 'state-inline' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} role={isError ? 'alert' : undefined}>
      <div className="state-icon" aria-hidden="true">
        {isError ? '⚠' : '📭'}
      </div>
      <div className="state-title">{shownTitle}</div>
      {hasDescription ? <div className="state-desc">{description}</div> : null}
      {hasAction ? (
        <Button variant="primary" size="sm" onClick={onAction}>
          {label}
        </Button>
      ) : null}
    </div>
  );
}
