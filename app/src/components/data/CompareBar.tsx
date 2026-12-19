import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../ui/Button';

export interface CompareBarProps {
  count: number;
  /** 对比篮上限，默认 3 */
  max?: number;
  visible: boolean;
  onClear: () => void;
  onGo: () => void;
}

/** 底部对比篮浮条：createPortal(document.body) → .compare-bar[hidden] + .compare-bar-inner；同步 body.has-compare-bar。 */
export function CompareBar({ count, max = 3, visible, onClear, onGo }: CompareBarProps) {
  const open = !!visible && count > 0;

  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.toggle('has-compare-bar', open);
    return () => {
      document.body.classList.remove('has-compare-bar');
    };
  }, [open]);

  if (typeof document === 'undefined' || !document.body) return null;

  return createPortal(
    <div className="compare-bar" role="region" aria-label="对比篮" hidden={!open}>
      <div className="compare-bar-inner">
        <div className="compare-bar-info">
          <span className="compare-bar-dot" />
          对比篮已选 <strong>{count}</strong> / {max}
        </div>
        <div className="compare-bar-actions">
          <Button variant="ghost" size="xs" onClick={onClear}>
            清空
          </Button>
          <Button variant="primary" size="xs" onClick={onGo}>
            去对比 →
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
