/**
 * 模拟页纯逻辑：棋盘模型 / 站位移动交换 / 装备增删 / 从阵容导入 / 序列化。
 * 无 React/DOM 依赖。
 */
import type { Comp, ItemRef, Positioning } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';

export const BOARD_COLS = 7;
export const BOARD_ROWS = 4;
export const MAX_ITEMS = 3;

export interface SimItem {
  key: string;
  name: string;
  imageUrl: string;
}

export interface SimUnit {
  uid: string;
  key: string;
  name: string;
  imageUrl: string;
  cost: number;
  star: number;
  items: SimItem[];
}

export interface SimBoard {
  cols: number;
  rows: number;
  cells: Array<SimUnit | null>;
}

export interface SimState {
  name: string;
  board: SimBoard;
}

let uidSeq = 1;
export function makeUid(prefix = 'u'): string {
  uidSeq += 1;
  return `${prefix}-${uidSeq}-${Math.random().toString(36).slice(2, 8)}`;
}

export function resetUidSeqForTest(n = 1): void {
  uidSeq = n;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.floor(asNumber(value, fallback));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function createEmptyBoard(cols = BOARD_COLS, rows = BOARD_ROWS): SimBoard {
  const c = clampInt(cols, 1, 12, BOARD_COLS);
  const r = clampInt(rows, 1, 8, BOARD_ROWS);
  return { cols: c, rows: r, cells: Array.from({ length: c * r }, () => null) };
}

export function cloneUnit(unit: SimUnit): SimUnit {
  return { ...unit, items: unit.items.map((it) => ({ ...it })) };
}

export function cloneBoard(board: SimBoard): SimBoard {
  return {
    cols: board.cols,
    rows: board.rows,
    cells: board.cells.map((cell) => (cell ? cloneUnit(cell) : null)),
  };
}

export function boardCellCount(board: SimBoard): number {
  return board.cols * board.rows;
}

export function isValidCell(board: SimBoard, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < boardCellCount(board);
}

export function boardUnitCount(board: SimBoard): number {
  let n = 0;
  for (const cell of board.cells) if (cell) n += 1;
  return n;
}

export function findUnitCell(board: SimBoard, uid: string): number {
  return board.cells.findIndex((cell) => cell?.uid === uid);
}

export function createSimItem(ref: Pick<ItemRef, 'key' | 'name' | 'imageUrl'>): SimItem {
  return {
    key: asText(ref.key).trim(),
    name: asText(ref.name).trim(),
    imageUrl: asText(ref.imageUrl).trim(),
  };
}

export function createSimUnit(
  source: {
    key?: unknown;
    name?: unknown;
    imageUrl?: unknown;
    cost?: unknown;
    star?: unknown;
    items?: unknown;
  },
  uidPrefix = 'u',
): SimUnit {
  const starRaw = Math.floor(asNumber(source.star, 1));
  const star = Math.min(3, Math.max(1, Number.isFinite(starRaw) ? starRaw : 1));
  const items = asArray<unknown>(source.items)
    .slice(0, MAX_ITEMS)
    .map((it) => {
      if (!isRecord(it)) return null;
      return createSimItem({ key: asText(it.key), name: asText(it.name), imageUrl: asText(it.imageUrl) });
    })
    .filter((it): it is SimItem => !!it && !!it.key);
  return {
    uid: makeUid(uidPrefix),
    key: asText(source.key).trim(),
    name: asText(source.name).trim() || '未知',
    imageUrl: asText(source.imageUrl).trim(),
    cost: Math.max(0, Math.floor(asNumber(source.cost, 0))),
    star,
    items,
  };
}

export function placeUnit(board: SimBoard, cellIndex: number, unit: SimUnit): SimBoard {
  if (!isValidCell(board, cellIndex)) return board;
  const next = cloneBoard(board);
  next.cells[cellIndex] = cloneUnit(unit);
  return next;
}

export function removeUnit(board: SimBoard, cellIndex: number): SimBoard {
  if (!isValidCell(board, cellIndex)) return board;
  if (!board.cells[cellIndex]) return board;
  const next = cloneBoard(board);
  next.cells[cellIndex] = null;
  return next;
}

/** 移动或交换：from -> to。目标为空则移动；目标有棋子则交换。 */
export function moveOrSwap(board: SimBoard, fromIndex: number, toIndex: number): SimBoard {
  if (!isValidCell(board, fromIndex) || !isValidCell(board, toIndex)) return board;
  if (fromIndex === toIndex) return board;
  const fromUnit = board.cells[fromIndex];
  if (!fromUnit) return board;
  const next = cloneBoard(board);
  const toUnit = next.cells[toIndex];
  next.cells[toIndex] = fromUnit ? cloneUnit(fromUnit) : null;
  next.cells[fromIndex] = toUnit ? cloneUnit(toUnit) : null;
  return next;
}

export interface AddItemResult {
  board: SimBoard;
  ok: boolean;
  reason?: 'max_items' | 'no_unit' | 'invalid_cell';
}

export function addItemToUnit(board: SimBoard, cellIndex: number, item: SimItem): AddItemResult {
  if (!isValidCell(board, cellIndex)) return { board, ok: false, reason: 'invalid_cell' };
  const unit = board.cells[cellIndex];
  if (!unit) return { board, ok: false, reason: 'no_unit' };
  if (unit.items.length >= MAX_ITEMS) return { board, ok: false, reason: 'max_items' };
  const next = cloneBoard(board);
  const target = next.cells[cellIndex];
  if (!target) return { board, ok: false, reason: 'no_unit' };
  target.items = [...target.items, { ...item }];
  return { board: next, ok: true };
}

export function removeItemFromUnit(board: SimBoard, cellIndex: number, itemSlot: number): SimBoard {
  if (!isValidCell(board, cellIndex)) return board;
  const unit = board.cells[cellIndex];
  if (!unit) return board;
  if (itemSlot < 0 || itemSlot >= unit.items.length) return board;
  const next = cloneBoard(board);
  const target = next.cells[cellIndex];
  if (!target) return board;
  target.items = target.items.filter((_, i) => i !== itemSlot);
  return next;
}

/** 右键升星：1->2->3->1。空格/越界/无棋子不变。 */
export function cycleUnitStar(board: SimBoard, cellIndex: number): SimBoard {
  if (!isValidCell(board, cellIndex)) return board;
  const unit = board.cells[cellIndex];
  if (!unit) return board;
  const next = cloneBoard(board);
  const target = next.cells[cellIndex];
  if (!target) return board;
  const cur = Math.min(3, Math.max(1, Math.floor(asNumber(target.star, 1))));
  target.star = cur >= 3 ? 1 : cur + 1;
  return next;
}

function toItemRefArray(raw: unknown): SimItem[] {
  return asArray<unknown>(raw)
    .slice(0, MAX_ITEMS)
    .map((it) => {
      if (!isRecord(it)) return null;
      const key = asText(it.key).trim();
      if (!key) return null;
      return {
        key,
        name: asText(it.name).trim(),
        imageUrl: asText(it.imageUrl).trim(),
      } as SimItem;
    })
    .filter((it): it is SimItem => !!it);
}

/**
 * 从阵容详情导入站位与推荐装备（best-effort）。
 * - 优先使用 positioning.units 的 cell + championKey
 * - 棋子属性从 comp.units/flexUnits 按 key 匹配，缺失则用 positioning 自带字段兜底
 * - 无有效站位或 positioning 落子为空时，按 comp.units+flexUnits 顺序一字排开兜底
 */
export function importFromComp(comp: unknown, positioning: unknown): SimBoard {
  const pos = isRecord(positioning) ? (positioning as Partial<Positioning>) : null;
  const cols = clampInt(pos?.columns, 1, 12, BOARD_COLS);
  const rows = clampInt(pos?.rows, 1, 8, BOARD_ROWS);
  const board = createEmptyBoard(cols, rows);

  const compRec = isRecord(comp) ? (comp as Partial<Comp>) : null;
  const pools = [...asArray<unknown>(compRec?.units), ...asArray<unknown>(compRec?.flexUnits)];
  const unitByKey = new Map<string, Record<string, unknown>>();
  const compSources: Record<string, unknown>[] = [];
  for (const u of pools) {
    if (!isRecord(u)) continue;
    compSources.push(u);
    const key = asText(u.key).trim();
    if (key && !unitByKey.has(key)) unitByKey.set(key, u);
  }

  const canUsePos = !!pos && pos.available !== false && asArray<unknown>(pos.units).length > 0;
  if (canUsePos && pos) {
    const rawUnits = asArray<unknown>(pos.units);
    const total = cols * rows;
    const used = new Set<number>();
    for (const pu of rawUnits) {
      if (!isRecord(pu)) continue;
      const cellNum = Number(pu.cell);
      if (!Number.isInteger(cellNum) || cellNum < 0 || cellNum >= total) continue;
      if (used.has(cellNum)) continue;
      used.add(cellNum);
      const key = asText(pu.championKey).trim() || asText(pu.key).trim();
      const ref = (key ? unitByKey.get(key) : undefined) ?? null;
      const name = asText(pu.name).trim() || asText(ref?.name).trim() || key || '未知';
      const imageUrl = asText(ref?.imageUrl).trim();
      const cost = Math.max(0, Math.floor(asNumber(ref?.cost, asNumber(pu.cost, 0))));
      const starRaw = Math.floor(asNumber(ref?.star, 1));
      const star = Math.min(3, Math.max(1, Number.isFinite(starRaw) ? starRaw : 1));
      const items = toItemRefArray(ref?.items);
      board.cells[cellNum] = {
        uid: makeUid('u'),
        key,
        name,
        imageUrl,
        cost,
        star,
        items,
      };
    }
    if (boardUnitCount(board) > 0 || compSources.length === 0) return board;
    // positioning 落子结果为空但阵容有棋子：回退到一字排开
  } else if (compSources.length === 0) {
    return board;
  }

  const totalCells = cols * rows;
  let cursor = 0;
  for (const src of compSources) {
    if (cursor >= totalCells) break;
    const key = asText(src.key).trim();
    const name = asText(src.name).trim();
    if (!key && !name) continue;
    board.cells[cursor] = createSimUnit(
      { key, name: name || key, imageUrl: asText(src.imageUrl).trim(), cost: asNumber(src.cost, 0), star: asNumber(src.star, 1), items: asArray<unknown>(src.items) },
      'u',
    );
    cursor += 1;
  }
  return board;
}

/** 费用筛选（1-5 费 chips；5费+ 单独 chip，空选 = 全部）。 */
export const COST_FILTER_OPTIONS = [1, 2, 3, 4, 5] as const;
export const COST_FILTER_MAX = 5;
/** "5费+" 内部哨兵值：语义 cost > 5（6 费及以上，不含 5 费）。 */
export const COST_FILTER_PLUS = COST_FILTER_MAX + 1;

export type ItemFilterCategory = 'core' | 'artifact' | 'radiant' | 'emblem' | 'support';

export const ITEM_FILTER_OPTIONS: ReadonlyArray<{ key: ItemFilterCategory; label: string }> = [
  { key: 'core', label: '成装' },
  { key: 'artifact', label: '神器' },
  { key: 'radiant', label: '光装' },
  { key: 'emblem', label: '纹章' },
  { key: 'support', label: '辅助装' },
];

function normalizeAliasKey(raw: string): ItemFilterCategory | null {
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  if (key === 'core' || key === 'completed' || key === 'craftable' || key === 'finished') return 'core';
  if (key === 'artifact' || key === 'artefact' || key === 'ornaments' || key === 'ornament' || key === 'shimmerscale') return 'artifact';
  if (key === 'radiant' || key === 'light' || key === 'luminous') return 'radiant';
  if (key === 'emblem' || key === 'symbol' || key === 'trait') return 'emblem';
  if (key === 'support' || key === 'assist' || key === 'consumable') return 'support';
  return null;
}

export function normalizeItemCategory(raw: unknown): ItemFilterCategory | 'other' {
  return normalizeAliasKey(asText(raw)) ?? 'other';
}

function parseCostToken(raw: unknown): number | null {
  if (raw === COST_FILTER_PLUS) return COST_FILTER_PLUS;
  if (typeof raw === 'string') {
    const token = raw.trim().toLowerCase();
    if (token === '5+' || token === '5plus' || token === '5p') return COST_FILTER_PLUS;
  }
  const n = Math.floor(asNumber(raw, NaN));
  if (!Number.isFinite(n) || n < 1 || n > COST_FILTER_MAX) return null;
  return n;
}

export function normalizeCostFilter(costs: unknown): number[] {
  const out: number[] = [];
  for (const raw of asArray<unknown>(costs)) {
    const n = parseCostToken(raw);
    if (n === null) continue;
    if (!out.includes(n)) out.push(n);
  }
  out.sort((a, b) => a - b);
  return out;
}

export function toggleCostFilter(costs: readonly unknown[], raw: unknown): number[] {
  if (raw === 'all') return [];
  const n = parseCostToken(raw);
  const current = normalizeCostFilter(costs);
  if (n === null) return current;
  const next = current.includes(n) ? current.filter((v) => v !== n) : [...current, n];
  next.sort((a, b) => a - b);
  return next;
}

function matchesCostFilter(cost: number, selected: ReadonlySet<number>): boolean {
  if (selected.has(cost)) return true;
  return selected.has(COST_FILTER_PLUS) && cost > COST_FILTER_MAX;
}

export function filterChampionsByCost<T>(list: readonly T[], costs: unknown): T[] {
  const source = asArray<T>(list);
  const selected = normalizeCostFilter(costs);
  if (!selected.length) return source;
  const set = new Set<number>(selected);
  return source.filter((champ) => {
    if (!isRecord(champ)) return false;
    const cost = Math.round(asNumber((champ as { cost?: unknown }).cost, 0));
    return matchesCostFilter(cost, set);
  });
}

export function normalizeItemFilter(categories: unknown): ItemFilterCategory[] {
  const allowed = new Set<ItemFilterCategory>(ITEM_FILTER_OPTIONS.map((o) => o.key));
  const out: ItemFilterCategory[] = [];
  for (const raw of asArray<unknown>(categories)) {
    const key = normalizeAliasKey(asText(raw));
    if (!key || !allowed.has(key)) continue;
    if (!out.includes(key)) out.push(key);
  }
  const order = ITEM_FILTER_OPTIONS.map((o) => o.key);
  out.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return out;
}

export function toggleItemFilter(categories: readonly unknown[], raw: unknown): ItemFilterCategory[] {
  if (raw === 'all') return [];
  const key = normalizeAliasKey(asText(raw));
  const current = normalizeItemFilter(categories);
  if (!key) return current;
  const next = current.includes(key) ? current.filter((v) => v !== key) : [...current, key];
  const order = ITEM_FILTER_OPTIONS.map((o) => o.key);
  next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return next;
}

export function filterItemsByCategory<T>(list: readonly T[], categories: unknown): T[] {
  const source = asArray<T>(list);
  const selected = normalizeItemFilter(categories);
  if (!selected.length) return source;
  const set = new Set<ItemFilterCategory>(selected);
  return source.filter((item) => {
    if (!isRecord(item)) return false;
    const cat = normalizeItemCategory((item as { category?: unknown }).category);
    return cat !== 'other' && set.has(cat);
  });
}

export interface SimStatePayload {
  version: 1;
  name: string;
  board: {
    cols: number;
    rows: number;
    cells: Array<{
      key: string;
      name: string;
      imageUrl: string;
      cost: number;
      star: number;
      items: Array<{ key: string; name: string; imageUrl: string }>;
    } | null>;
  };
}

export function serializeState(state: SimState): SimStatePayload {
  return {
    version: 1,
    name: asText(state.name).trim() || '未命名方案',
    board: {
      cols: state.board.cols,
      rows: state.board.rows,
      cells: state.board.cells.map((cell) => {
        if (!cell) return null;
        return {
          key: cell.key,
          name: cell.name,
          imageUrl: cell.imageUrl,
          cost: cell.cost,
          star: cell.star,
          items: cell.items.slice(0, MAX_ITEMS).map((it) => ({
            key: it.key,
            name: it.name,
            imageUrl: it.imageUrl,
          })),
        };
      }),
    },
  };
}

export function parseState(payload: unknown, fallbackName = '未命名方案'): SimState {
  const root = isRecord(payload) ? payload : null;
  const boardRaw = root && isRecord(root.board) ? root.board : null;
  const cols = clampInt(boardRaw?.cols, 1, 12, BOARD_COLS);
  const rows = clampInt(boardRaw?.rows, 1, 8, BOARD_ROWS);
  const board = createEmptyBoard(cols, rows);
  const rawCells = boardRaw ? asArray<unknown>(boardRaw.cells) : [];
  const total = cols * rows;
  for (let i = 0; i < total; i += 1) {
    const cell = rawCells[i];
    if (!isRecord(cell)) continue;
    const key = asText(cell.key).trim();
    const name = asText(cell.name).trim();
    if (!key && !name) continue;
    board.cells[i] = createSimUnit(
      {
        key,
        name: name || key,
        imageUrl: asText(cell.imageUrl).trim(),
        cost: asNumber(cell.cost, 0),
        star: asNumber(cell.star, 1),
        items: asArray<unknown>(cell.items),
      },
      'u',
    );
  }
  const name = asText(root?.name).trim() || fallbackName;
  return { name, board };
}

export function createEmptyState(name = '新方案'): SimState {
  return { name, board: createEmptyBoard() };
}

/** 按 ID 查找模拟方案（忽略空白 ID）。 */
export function resolvePlanById<T extends { id: string }>(plans: readonly T[], planId: unknown): T | null {
  const id = asText(planId).trim();
  if (!id) return null;
  for (const plan of asArray<T>(plans)) {
    if (plan && plan.id === id) return plan;
  }
  return null;
}

