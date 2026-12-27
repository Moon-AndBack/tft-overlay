import { useCallback, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { SafeImg } from '../../components/ui/SafeImg';
import { costClassFor } from '../../lib/cost';
import { dataCache } from '../../lib/dataCache';
import type { SimBoard, SimItem, SimUnit } from './logic';
import { buildSimChampionTooltip, buildSimItemTooltip } from './simTooltip';

interface Props {
  board: SimBoard;
  selectedCell: number | null;
  onCellClick: (index: number) => void;
  onDropToCell: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (cellIndex: number, slot: number) => void;
  onRemoveUnit: (cellIndex: number) => void;
  onDropItem?: (cellIndex: number, itemKey: string) => void;
  onCycleStar?: (cellIndex: number) => void;
  /** 来自英雄池的拖拽悬停格（空格可放置）。 */
  externalDragOver?: number | null;
  /** 来自装备池的拖拽悬停格（有棋子格可放置）。 */
  externalItemDragOver?: number | null;
}

interface DragState {
  from: number;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
}

interface GhostState {
  x: number;
  y: number;
  unit: SimUnit;
}

const DRAG_THRESHOLD = 6;

function cellFromPoint(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y);
  if (!(el instanceof HTMLElement)) return null;
  const cellEl = el.closest<HTMLElement>('[data-sim-cell]');
  if (!cellEl) return null;
  const raw = cellEl.dataset.simCell;
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isInteger(n) ? n : null;
}

function UnitItems({ items, cellIndex, onRemove }: { items: SimItem[]; cellIndex: number; onRemove: (cellIndex: number, slot: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="sim-unit-items" aria-label="已装备">
      {items.map((it, slot) => {
        const tip = buildSimItemTooltip(dataCache.lookupItem(it.key) ?? it);
        const label = it.name || it.key;
        return (
        <button
          key={`${it.key}-${slot}`}
          type="button"
          className="sim-item-chip"
          data-tooltip={tip}
          aria-label={`${label}（点击移除）`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(cellIndex, slot);
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <SafeImg src={it.imageUrl} alt={label} className="sim-item-chip-img" />
          <span className="sim-item-chip-x" aria-hidden="true">×</span>
        </button>
        );
      })}
    </div>
  );
}

function UnitCard({ unit }: { unit: SimUnit }) {
  const costClass = costClassFor(unit.cost);
  return (
    <div className={['sim-unit', costClass].filter(Boolean).join(' ')}>
      <SafeImg src={unit.imageUrl} alt={unit.name} className="sim-unit-img" />
      {unit.star >= 2 ? <span className="sim-unit-star">{'★'.repeat(unit.star)}</span> : null}
      <span className="sim-unit-name">{unit.name}</span>
    </div>
  );
}

export function SimulatorBoard({
  board,
  selectedCell,
  onCellClick,
  onDropToCell,
  onRemoveItem,
  onRemoveUnit,
  onDropItem,
  onCycleStar,
  externalDragOver = null,
  externalItemDragOver = null,
}: Props) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [ghost, setGhost] = useState<GhostState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>, index: number, unit: SimUnit | null) => {
    if (!unit || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    dragRef.current = { from: index, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.dragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD) {
      st.dragging = true;
      setDragFrom(st.from);
      const unit = board.cells[st.from];
      if (unit) setGhost({ x: e.clientX, y: e.clientY, unit });
    }
    if (st.dragging) {
      setDragOver(cellFromPoint(e.clientX, e.clientY));
      setGhost((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : prev));
      e.preventDefault();
    }
  }, [board.cells]);

  const endDrag = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const wasDragging = st.dragging;
    const from = st.from;
    const target = wasDragging ? cellFromPoint(e.clientX, e.clientY) : null;
    dragRef.current = null;
    setDragFrom(null);
    setDragOver(null);
    setGhost(null);
    try { (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
    if (wasDragging) {
      suppressClickRef.current = true;
      if (target !== null && target !== from) onDropToCell(from, target);
    }
  }, [onDropToCell]);

  const onPointerCancel = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragFrom(null);
    setDragOver(null);
    setGhost(null);
  }, []);

  const handleCellClick = useCallback((index: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onCellClick(index);
  }, [onCellClick]);

  const handleDragOver = useCallback((e: ReactDragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-sim-item')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const handleDrop = useCallback((e: ReactDragEvent<HTMLDivElement>, cellIndex: number) => {
    const key = e.dataTransfer.getData('application/x-sim-item');
    if (key && onDropItem) {
      e.preventDefault();
      onDropItem(cellIndex, key);
    }
  }, [onDropItem]);

  const handleContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>, index: number) => {
    if (!onCycleStar) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    e.preventDefault();
    onCycleStar(index);
  }, [onCycleStar]);

  const rows: Array<Array<{ index: number; unit: SimUnit | null }>> = [];
  for (let r = 0; r < board.rows; r += 1) {
    const row: Array<{ index: number; unit: SimUnit | null }> = [];
    for (let c = 0; c < board.cols; c += 1) {
      const index = r * board.cols + c;
      row.push({ index, unit: board.cells[index] ?? null });
    }
    rows.push(row);
  }

  const activeDragOver = dragOver ?? externalDragOver;

  return (
    <>
      <div
        className="sim-board board"
        aria-label="模拟棋盘"
        style={{
          ['--board-cols' as string]: String(board.cols),
          ['--board-2c' as string]: String(board.cols * 2),
          ['--board-2c1' as string]: String(board.cols * 2 + 1),
        }}
      >
        {rows.map((row, rowIndex) => {
          const isFront = rowIndex === 0;
          const isBack = rowIndex === board.rows - 1;
          const isOffset = rowIndex % 2 === 1;
          const label = isFront ? '前排' : isBack ? '后排' : '中排';
          const cellsStyle = { ['--board-cols' as string]: String(board.cols) };
          return (
            <div className={['board-row', isOffset ? 'is-offset' : ''].filter(Boolean).join(' ')} key={rowIndex}>
              <div className={['board-row-label', isFront ? 'is-front' : '', isBack ? 'is-back' : ''].filter(Boolean).join(' ')}>
                {label}
              </div>
              <div className="board-row-cells" style={cellsStyle}>
                {row.map(({ index, unit }) => {
                  const selected = selectedCell === index;
                  const dragging = dragFrom === index;
                  const isDragSource = dragFrom !== null;
                  const champOver = activeDragOver === index && (isDragSource ? dragFrom !== index : !unit);
                  const itemOver = externalItemDragOver === index && !!unit;
                  const over = champOver || itemOver;
                  if (!unit) {
                    return (
                      <div
                        key={index}
                        data-sim-cell={index}
                        className={['board-cell', 'is-empty', 'sim-cell', selected ? 'is-selected' : '', champOver ? 'is-drop-target' : ''].filter(Boolean).join(' ')}
                        onClick={() => handleCellClick(index)}
                        role="button"
                        tabIndex={0}
                        aria-label={`空格 ${index + 1}`}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCellClick(index); } }}
                      />
                    );
                  }
                  const tip = buildSimChampionTooltip({ name: unit.name, cost: unit.cost, key: unit.key, star: unit.star });
                  return (
                    <div
                      key={index}
                      data-sim-cell={index}
                      className={[
                        'board-cell', 'is-occupied', 'sim-cell',
                        unit.cost ? costClassFor(unit.cost) : '',
                        selected ? 'is-selected' : '',
                        dragging ? 'is-dragging' : '',
                        over ? 'is-drop-target' : '',
                      ].filter(Boolean).join(' ')}
                      onPointerDown={(e) => onPointerDown(e, index, unit)}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={onPointerCancel}
                      onClick={() => handleCellClick(index)}
                      onContextMenu={(e) => handleContextMenu(e, index)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, index)}
                      onDragStart={(e) => e.preventDefault()}
                      role="button"
                      tabIndex={0}
                      aria-label={`${unit.name}，${unit.star}星，第 ${index + 1} 格`}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCellClick(index); } }}
                      data-tooltip={tip}
                    >
                      <button
                        type="button"
                        className="sim-unit-remove"
                        aria-label={`移除 ${unit.name}`}
                        title="移除该棋子"
                        onPointerDown={(e) => { e.stopPropagation(); }}
                        onClick={(e) => { e.stopPropagation(); onRemoveUnit(index); }}
                      >
                        ×
                      </button>
                      <UnitCard unit={unit} />
                      <UnitItems items={unit.items} cellIndex={index} onRemove={onRemoveItem} />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {ghost ? (
        <div className="sim-drag-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
          <div className={['sim-drag-ghost-inner', costClassFor(ghost.unit.cost)].filter(Boolean).join(' ')}>
            <SafeImg src={ghost.unit.imageUrl} alt="" className="sim-drag-ghost-img" />
            <span className="sim-drag-ghost-name">{ghost.unit.name}</span>
          </div>
        </div>
      ) : null}
    </>
  );
}
