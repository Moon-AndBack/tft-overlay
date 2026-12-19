import type { CSSProperties } from 'react';
import type { BoardModel } from '../../lib/board';
import { BoardCell } from './BoardCell';

type BoardVars = CSSProperties & {
  '--board-cols'?: string;
  '--board-2c'?: string;
  '--board-2c1'?: string;
};
type BoardColsVar = CSSProperties & { '--board-cols'?: string };

export interface BoardGridProps {
  model: BoardModel;
  className?: string;
}

/**
 * 站位棋盘（仅视觉渲染，不做任何错位/越界计算——全部来自 buildBoardModel 模型）：
 * .board（内联 --board-cols / --board-2c / --board-2c1）→ .board-row(.is-offset) → 行标签 + .board-row-cells → BoardCell。
 */
export function BoardGrid({ model, className }: BoardGridProps) {
  const cols = model.columns;
  const boardStyle: BoardVars = {
    '--board-cols': String(cols),
    '--board-2c': String(cols * 2),
    '--board-2c1': String(cols * 2 + 1),
  };
  const cellsStyle: BoardColsVar = { '--board-cols': String(cols) };

  return (
    <div className={['board', className].filter(Boolean).join(' ')} style={boardStyle}>
      {model.boardRows.map((row) => (
        <div className={['board-row', row.isOffset ? 'is-offset' : ''].filter(Boolean).join(' ')} key={row.rowIndex}>
          <div
            className={['board-row-label', row.isFront ? 'is-front' : '', row.isBack ? 'is-back' : '']
              .filter(Boolean)
              .join(' ')}
          >
            {row.label}
          </div>
          <div className="board-row-cells" style={cellsStyle}>
            {row.cells.map((cell) => (
              <BoardCell key={cell.cellIndex} cell={cell} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
