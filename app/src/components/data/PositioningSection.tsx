import type { ReactNode } from 'react';
import type { Comp, Positioning } from '../../types';
import {
  BOARD_FALLBACK_NO_POSITIONING,
  BOARD_FALLBACK_NO_SAMPLES,
  buildBoardModel,
} from '../../lib/board';
import { dataCache } from '../../lib/dataCache';
import { Button } from '../ui/Button';
import { SectionTitle } from '../ui/SectionTitle';
import { BoardGrid } from './BoardGrid';

export interface PositioningSectionProps {
  comp: Comp;
  positioning: Positioning | null | undefined;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

/** 站位参考区块：loading / error+重试 / available=false 或空样本降级 / 正常渲染 BoardGrid + 备注。 */
export function PositioningSection({ comp, positioning, loading = false, error, onRetry }: PositioningSectionProps) {
  const pos: Positioning | null = positioning !== null && typeof positioning === 'object' ? positioning : null;
  const model = buildBoardModel(comp, pos, dataCache.lookupChampion);

  let body: ReactNode;
  if (!pos) {
    if (error) {
      body = (
        <div className="board-fallback board-error">
          <div className="board-fallback-text">站位信息加载失败：{error}</div>
          {onRetry ? (
            <Button variant="ghost" size="sm" onClick={onRetry}>
              重试
            </Button>
          ) : null}
        </div>
      );
    } else if (loading) {
      body = (
        <div className="board-fallback board-loading" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>正在加载站位信息…</span>
        </div>
      );
    } else {
      body = (
        <div className="board-fallback">
          <div className="board-fallback-text">{model.fallbackText ?? BOARD_FALLBACK_NO_POSITIONING}</div>
        </div>
      );
    }
  } else if (!model.available) {
    body = (
      <div className="board-fallback">
        <div className="board-fallback-text">{model.fallbackText ?? BOARD_FALLBACK_NO_SAMPLES}</div>
      </div>
    );
  } else {
    body = (
      <>
        <BoardGrid model={model} />
        <div className="board-notes muted">
          {model.notes.map((note, index) => (
            <span key={index} className={note.tone === 'warn' ? 'text-warn' : undefined}>
              {note.text}
            </span>
          ))}
        </div>
      </>
    );
  }

  return (
    <section className="detail-section card-soft positioning-section">
      <SectionTitle title="站位参考" meta={model.columnsLabel} />
      {body}
    </section>
  );
}
