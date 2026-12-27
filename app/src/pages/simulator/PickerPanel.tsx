import { useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Champion, Item } from '../../types';
import { StateBlock } from '../../components/ui';
import { SafeImg } from '../../components/ui/SafeImg';
import { costClassFor } from '../../lib/cost';
import { COST_FILTER_OPTIONS, COST_FILTER_PLUS, ITEM_FILTER_OPTIONS } from './logic';
import type { ItemFilterCategory } from './logic';
import { buildSimChampionTooltip, buildSimItemTooltip } from './simTooltip';

interface Props {
  pickerTab: 'champions' | 'items';
  onPickerTabChange: (tab: 'champions' | 'items') => void;
  championSearch: string;
  onChampionSearchChange: (v: string) => void;
  filteredChampions: Champion[];
  totalChampionsCount: number;
  championCosts: readonly number[];
  onToggleChampionCost: (raw: string) => void;
  champsLoading: boolean;
  champsError: string | null;
  onRetryChamps: () => void;
  filteredItems: Item[];
  totalItemsCount: number;
  itemCategories: readonly ItemFilterCategory[];
  onToggleItemCategory: (raw: string) => void;
  itemsLoading: boolean;
  itemsError: string | null;
  onRetryItems: () => void;
  onPlaceChampion: (champ: Champion) => void;
  onAddItem: (item: Item) => void;
  onDropChampionToCell: (cellIndex: number, champ: Champion) => void;
  onDropItemToCell: (cellIndex: number, item: Item) => void;
  onDragOverCell: (cellIndex: number | null, kind: 'champion' | 'item') => void;
}

type DragKind = 'champion' | 'item';

interface DragState {
  kind: DragKind;
  champ?: Champion;
  item?: Item;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
}

interface GhostState {
  kind: DragKind;
  name: string;
  imageUrl: string;
  cost?: number;
  x: number;
  y: number;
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

export function PickerPanel(props: Props) {
  const {
    pickerTab,
    onPickerTabChange,
    championSearch,
    onChampionSearchChange,
    filteredChampions,
    totalChampionsCount,
    championCosts,
    onToggleChampionCost,
    champsLoading,
    champsError,
    onRetryChamps,
    filteredItems,
    totalItemsCount,
    itemCategories,
    onToggleItemCategory,
    itemsLoading,
    itemsError,
    onRetryItems,
    onPlaceChampion,
    onAddItem,
    onDropChampionToCell,
    onDropItemToCell,
    onDragOverCell,
  } = props;

  const [ghost, setGhost] = useState<GhostState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  const allCostsActive = championCosts.length === 0;
  const allItemCatsActive = itemCategories.length === 0;
  const plusCostActive = championCosts.includes(COST_FILTER_PLUS);

  const beginDrag = useCallback((e: ReactPointerEvent<HTMLButtonElement>, state: Omit<DragState, 'pointerId' | 'startX' | 'startY' | 'dragging'>) => {
    if (e.button !== 0) return;
    dragRef.current = { ...state, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.dragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD) {
      st.dragging = true;
    }
    if (st.dragging) {
      const name = st.kind === 'champion' ? (st.champ?.name ?? '') : (st.item?.name || st.item?.key || '');
      const imageUrl = st.kind === 'champion' ? (st.champ?.imageUrl ?? '') : (st.item?.imageUrl ?? '');
      setGhost({ kind: st.kind, name, imageUrl, cost: st.champ?.cost, x: e.clientX, y: e.clientY });
      onDragOverCell(cellFromPoint(e.clientX, e.clientY), st.kind);
      e.preventDefault();
    }
  }, [onDragOverCell]);

  const finishDrag = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const wasDragging = st.dragging;
    const targetCell = wasDragging ? cellFromPoint(e.clientX, e.clientY) : null;
    const kind = st.kind;
    const champ = st.champ;
    const item = st.item;
    dragRef.current = null;
    setGhost(null);
    onDragOverCell(null, kind);
    try { (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
    if (wasDragging) {
      suppressClickRef.current = true;
      if (targetCell !== null) {
        if (kind === 'champion' && champ) onDropChampionToCell(targetCell, champ);
        if (kind === 'item' && item) onDropItemToCell(targetCell, item);
      }
      return;
    }
    // short click (no drag)
    suppressClickRef.current = true;
    if (kind === 'champion' && champ) onPlaceChampion(champ);
    if (kind === 'item' && item) onAddItem(item);
  }, [onAddItem, onDragOverCell, onDropChampionToCell, onDropItemToCell, onPlaceChampion]);

  const cancelDrag = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const kind = st.kind;
    dragRef.current = null;
    setGhost(null);
    onDragOverCell(null, kind);
  }, [onDragOverCell]);

  const onChampClick = useCallback((e: React.MouseEvent<HTMLButtonElement>, champ: Champion) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onPlaceChampion(champ);
  }, [onPlaceChampion]);

  const onItemClick = useCallback((e: React.MouseEvent<HTMLButtonElement>, item: Item) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onAddItem(item);
  }, [onAddItem]);

  const onChampKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>, champ: Champion) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPlaceChampion(champ);
    }
  }, [onPlaceChampion]);

  const onItemKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>, item: Item) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onAddItem(item);
    }
  }, [onAddItem]);

  return (
    <div className="sim-picker" aria-label="棋子与装备">
      <div className="sim-picker-top">
        <div className="segmented sim-picker-tabs" role="tablist" aria-label="选择器">
          <button
            type="button"
            role="tab"
            aria-selected={pickerTab === 'champions'}
            className={`segment${pickerTab === 'champions' ? ' is-active' : ''}`}
            onClick={() => onPickerTabChange('champions')}
          >
            棋子
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pickerTab === 'items'}
            className={`segment${pickerTab === 'items' ? ' is-active' : ''}`}
            onClick={() => onPickerTabChange('items')}
          >
            装备
          </button>
        </div>
        <span className="sim-inline-muted sim-picker-hint">
          {pickerTab === 'champions' ? '点击放入，或长按拖动到棋盘格' : '点击添加到选中棋子，也可长按拖动到棋子'}
        </span>
      </div>

      {pickerTab === 'champions' ? (
        <div className="sim-picker-body" role="tabpanel">
          <div className="sim-picker-toolbar">
            <input
              className="sim-input"
              type="search"
              value={championSearch}
              onChange={(e) => onChampionSearchChange(e.target.value)}
              placeholder="搜索棋子名称/Key"
              aria-label="搜索棋子"
            />
            <span className="muted sim-picker-count">{filteredChampions.length} / {totalChampionsCount} 个</span>
          </div>
          <div className="sim-cost-filter" role="group" aria-label="按费用筛选棋子">
            <button
              type="button"
              className={`cost-chip${allCostsActive ? ' is-active' : ''}`}
              aria-pressed={allCostsActive}
              onClick={() => onToggleChampionCost('all')}
            >
              全部
            </button>
            {COST_FILTER_OPTIONS.map((cost) => {
              const active = championCosts.includes(cost);
              return (
                <button
                  key={cost}
                  type="button"
                  className={`cost-chip cost-${cost}${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onToggleChampionCost(String(cost))}
                >
                  {cost} 费
                </button>
              );
            })}
            <button
              type="button"
              className={`cost-chip cost-plus${plusCostActive ? ' is-active' : ''}`}
              aria-pressed={plusCostActive}
              onClick={() => onToggleChampionCost('5+')}
            >
              5费+
            </button>
          </div>
          {champsLoading && filteredChampions.length === 0 ? (
            <StateBlock kind="loading" loadingText="正在加载棋子列表…" skeletonCount={2} />
          ) : null}
          {champsError && filteredChampions.length === 0 ? (
            <StateBlock kind="error" title="加载棋子失败" description={champsError} actionLabel="重试" onAction={onRetryChamps} />
          ) : null}
          {!champsLoading && !champsError && filteredChampions.length === 0 ? (
            <StateBlock kind="empty" title="没有匹配的棋子" description="请尝试清空搜索词或调整费用筛选。" />
          ) : null}
          {filteredChampions.length > 0 ? (
            <div className="sim-chip-grid" aria-label="棋子列表">
              {filteredChampions.map((champ) => {
                const tip = buildSimChampionTooltip(champ);
                return (
                <button
                  key={champ.key}
                  type="button"
                  className={['sim-pick-chip', 'sim-pick-chip-champ', costClassFor(champ.cost)].filter(Boolean).join(' ')}
                  data-tooltip={tip}
                  onPointerDown={(e) => beginDrag(e, { kind: 'champion', champ })}
                  onPointerMove={onPointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={cancelDrag}
                  onClick={(e) => onChampClick(e, champ)}
                  onKeyDown={(e) => onChampKeyDown(e, champ)}
                  onDragStart={(e) => e.preventDefault()}
                >
                  <SafeImg src={champ.imageUrl} alt={champ.name} className="sim-pick-img" />
                  <span className="sim-pick-name">{champ.name}</span>
                </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="sim-picker-body" role="tabpanel">
          <div className="sim-picker-toolbar">
            <span className="muted sim-picker-count">{filteredItems.length} / {totalItemsCount} 个</span>
          </div>
          <div className="sim-cost-filter" role="group" aria-label="按类型筛选装备">
            <button
              type="button"
              className={`cost-chip${allItemCatsActive ? ' is-active' : ''}`}
              aria-pressed={allItemCatsActive}
              onClick={() => onToggleItemCategory('all')}
            >
              全部
            </button>
            {ITEM_FILTER_OPTIONS.map((opt) => {
              const active = itemCategories.includes(opt.key);
              return (
                <button
                  key={opt.key}
                  type="button"
                  className={`cost-chip${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onToggleItemCategory(opt.key)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {itemsLoading && filteredItems.length === 0 ? (
            <StateBlock kind="loading" loadingText="正在加载装备列表…" skeletonCount={2} />
          ) : null}
          {itemsError && filteredItems.length === 0 ? (
            <StateBlock kind="error" title="加载装备失败" description={itemsError} actionLabel="重试" onAction={onRetryItems} />
          ) : null}
          {!itemsLoading && !itemsError && filteredItems.length === 0 ? (
            <StateBlock kind="empty" title="没有匹配的装备" description="请尝试切换类型筛选或稍后重试。" />
          ) : null}
          {filteredItems.length > 0 ? (
            <div className="sim-chip-grid sim-chip-grid-items" aria-label="装备列表">
              {filteredItems.map((item) => {
                const tip = buildSimItemTooltip(item);
                const label = item.name || item.key;
                return (
                <button
                  key={item.key}
                  type="button"
                  className="sim-pick-chip sim-pick-chip-item sim-pick-chip-draggable"
                  data-tooltip={tip}
                  onPointerDown={(e) => beginDrag(e, { kind: 'item', item })}
                  onPointerMove={onPointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={cancelDrag}
                  onClick={(e) => onItemClick(e, item)}
                  onKeyDown={(e) => onItemKeyDown(e, item)}
                  onDragStart={(e) => e.preventDefault()}
                >
                  <SafeImg src={item.imageUrl} alt={label} className="sim-pick-img sim-pick-img-item" />
                  <span className="sim-pick-name">{label}</span>
                </button>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {ghost ? (
        <div className="sim-drag-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
          <div className={['sim-drag-ghost-inner', ghost.kind === 'champion' ? costClassFor(ghost.cost) : ''].filter(Boolean).join(' ')}>
            <SafeImg src={ghost.imageUrl} alt="" className="sim-drag-ghost-img" />
            <span className="sim-drag-ghost-name">{ghost.name}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
