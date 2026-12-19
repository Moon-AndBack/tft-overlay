/**
 * 站位棋盘纯模型（与旧版 components 的 positioningSectionHtml / boardCellHtml 对齐）。
 * 负责：列/行归一化、cell 行优先解析、越界/重复忽略计数、行顺序翻转、交错偏移行、
 * 单位匹配（comp.units + flexUnits + 可选 lookup）、费用色/解锁优先级、备注与降级文案。
 */
import type { DisplayRowOrder } from '../types';
import { asArray, asNumber, asText, int, pct } from './format';
import { resolveCostTier } from './cost';
import { unlockOf, unlockText } from './unlock';

/** 无 positioning 时的降级文案。 */
export const BOARD_FALLBACK_NO_POSITIONING = '暂无站位数据';
/** 无可用站位样本时的降级文案（Base，全部被忽略时会追加忽略数量）。 */
export const BOARD_FALLBACK_NO_SAMPLES = '该阵容暂无可用站位样本，可参考上方主力棋子的分组与装备推荐。';

/** 按英雄 key 查找缓存的回调（对应旧 store.lookupChampion；可省略）。 */
export type BoardChampionLookup = (key: string) => unknown;

/** 占用格的棋子视图。 */
export interface BoardUnitModel {
  key: string;
  name: string;
  imageUrl: string;
  costClass: string;
  unlock: string[];
  unlockText: string;
  isCore: boolean;
  star: number;
  concentration: number;
  sampleN: number;
  /** 完整悬停提示（对齐旧 boardCellHtml 的 title）。 */
  title: string;
}

/** 棋盘单格：空格 unit 为 null。 */
export interface BoardCellModel {
  /** 行优先格编号 rowIndex * columns + col */
  cellIndex: number;
  unit: BoardUnitModel | null;
}

/** 棋盘一行（按显示顺序排列在 boardRows 中）。 */
export interface BoardRowModel {
  /** 逻辑行号 0..rows-1（0 = 前排，按行优先编号） */
  rowIndex: number;
  /** 显示顺序 0..rows-1（back_to_front 时首行是后排） */
  displayIndex: number;
  label: '前排' | '中排' | '后排';
  isFront: boolean;
  isBack: boolean;
  /** 显示顺序第 2、4 行（displayIndex % 2 === 1）为交错偏移行（对应 .board-row.is-offset）。 */
  isOffset: boolean;
  cells: BoardCellModel[];
}

/** 棋盘下方备注条目。 */
export interface BoardNoteModel {
  text: string;
  tone: 'normal' | 'warn';
}

/** 降级原因：无 positioning / 无样本（available=false 或 units 为空）/ 有样本但全部越界或重复。 */
export type BoardFallbackKind = 'no-positioning' | 'no-samples' | 'all-ignored';

/** 站位区块渲染模型。 */
export interface BoardModel {
  columns: number;
  rows: number;
  /** 区块头 meta 文案：`${columns} 列 × ${rows} 行` */
  columnsLabel: string;
  /** 是否可渲染棋盘（至少 1 个合法占用格）。false 时看 fallbackKind / fallbackText。 */
  available: boolean;
  rowOrder: DisplayRowOrder;
  /** 按显示顺序排列的行模型；不可渲染时为 []。 */
  boardRows: BoardRowModel[];
  /** 备注列表（顺序说明、金框=核心、解锁说明、忽略提示）；不可渲染时为 []。 */
  notes: BoardNoteModel[];
  hasUnlockCells: boolean;
  /** 被忽略的越界 / 非整数 / 非对象 / 重复 cell 条数。 */
  ignoredCount: number;
  fallbackKind: BoardFallbackKind | null;
  fallbackText: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function normalizeColumns(raw: unknown): number {
  const value = Math.floor(asNumber(raw, 7));
  if (!Number.isFinite(value) || value < 1) return 7;
  return Math.min(12, value);
}

function normalizeRows(raw: unknown): number {
  const value = Math.floor(asNumber(raw, 4));
  if (!Number.isFinite(value) || value < 1) return 4;
  return Math.min(8, value);
}

function fallbackModel(
  columns: number,
  rows: number,
  rowOrder: DisplayRowOrder,
  kind: BoardFallbackKind,
  text: string,
  ignoredCount = 0,
): BoardModel {
  return {
    columns,
    rows,
    columnsLabel: `${columns} 列 × ${rows} 行`,
    available: false,
    rowOrder,
    boardRows: [],
    notes: [],
    hasUnlockCells: false,
    ignoredCount,
    fallbackKind: kind,
    fallbackText: text,
  };
}

/**
 * 构建站位棋盘模型。
 * @param comp 归一化 Comp（容错 null / 缺字段；取 units + flexUnits 按 key 建索引，首个优先）
 * @param positioning opgg_comp_detail.positioning（容错 null / 缺字段）
 * @param lookup 可选英雄缓存回退（同 key 的 comp 单位不存在时用其 name/imageUrl/cost/unlock 等）
 */
export function buildBoardModel(
  comp: unknown,
  positioning: unknown,
  lookup?: BoardChampionLookup,
): BoardModel {
  const pos = isRecord(positioning) ? positioning : null;
  const columns = normalizeColumns(pos ? pos.columns : undefined);
  const rows = normalizeRows(pos ? pos.rows : undefined);
  const rowOrder: DisplayRowOrder = pos && pos.displayRowOrder === 'back_to_front' ? 'back_to_front' : 'front_to_back';
  if (!pos) {
    return fallbackModel(columns, rows, 'front_to_back', 'no-positioning', BOARD_FALLBACK_NO_POSITIONING);
  }

  const rawUnits = asArray<unknown>(pos.units);
  if (pos.available === false || rawUnits.length === 0) {
    return fallbackModel(columns, rows, rowOrder, 'no-samples', BOARD_FALLBACK_NO_SAMPLES);
  }

  const compRecord: Record<string, unknown> = isRecord(comp) ? comp : {};
  const unitByKey = new Map<string, Record<string, unknown>>();
  const pools = [...asArray<unknown>(compRecord.units), ...asArray<unknown>(compRecord.flexUnits)];
  for (const u of pools) {
    if (!isRecord(u)) continue;
    const key = asText(u.key);
    if (key && !unitByKey.has(key)) unitByKey.set(key, u);
  }

  // cell 行优先解析；先到先得，越界/非整数/非对象/重复计入 ignored。
  const slots = new Map<number, Record<string, unknown>>();
  let ignored = 0;
  const totalCells = rows * columns;
  for (const pu of rawUnits) {
    if (!isRecord(pu)) {
      ignored++;
      continue;
    }
    const cellNum = Number(pu.cell);
    if (!Number.isInteger(cellNum) || cellNum < 0 || cellNum >= totalCells) {
      ignored++;
      continue;
    }
    if (slots.has(cellNum)) {
      ignored++;
      continue;
    }
    slots.set(cellNum, pu);
  }

  if (slots.size === 0) {
    const suffix = ignored > 0 ? `（已忽略 ${ignored} 条越界或重复的站位数据）` : '';
    return fallbackModel(columns, rows, rowOrder, 'all-ignored', `${BOARD_FALLBACK_NO_SAMPLES}${suffix}`, ignored);
  }

  const lookupFn = typeof lookup === 'function' ? lookup : undefined;
  let hasUnlockCells = false;
  const unitModels = new Map<number, BoardUnitModel>();
  for (const [cellIdx, pu] of slots) {
    const key = asText(pu.championKey) || asText(pu.key);
    const unitRef = unitByKey.get(key) ?? null;
    let looked: unknown = null;
    if (lookupFn && key) {
      try {
        looked = lookupFn(key);
      } catch {
        looked = null;
      }
    }
    const lookedRecord = isRecord(looked) ? looked : null;
    const ref: Record<string, unknown> = unitRef ?? lookedRecord ?? {};
    const name = asText(pu.name) || asText(ref.name) || '未知';
    let star = Math.floor(asNumber(ref.star, 1));
    if (!Number.isFinite(star) || star < 1) star = 1;
    if (star > 3) star = 3;
    const isCore = !!ref.isCore;
    // 费用：站位 unit.cost 优先，其次同 key 的单位 / 英雄缓存
    const costNum = resolveCostTier(pu.cost, resolveCostTier(ref.cost, lookedRecord ? lookedRecord.cost : undefined));
    const costClass = costNum ? `cost-${costNum}` : '';
    const unlock = unlockOf(pu, ref, lookupFn);
    const unlockStr = unlockText(unlock);
    if (unlock.length) hasUnlockCells = true;
    const title =
      name +
      (isCore ? ' · 核心' : '') +
      ' · 集中度 ' +
      pct(pu.concentration, 0) +
      ' · 样本 ' +
      int(pu.sampleN) +
      (unlock.length ? ' · 解锁：' + unlockStr : '');
    unitModels.set(cellIdx, {
      key,
      name,
      imageUrl: asText(ref.imageUrl),
      costClass,
      unlock,
      unlockText: unlockStr,
      isCore,
      star,
      concentration: asNumber(pu.concentration, 0),
      sampleN: asNumber(pu.sampleN, 0),
      title,
    });
  }

  const rowIndexes: number[] = [];
  for (let r = 0; r < rows; r++) rowIndexes.push(r);
  if (rowOrder === 'back_to_front') rowIndexes.reverse();

  const boardRows: BoardRowModel[] = rowIndexes.map((rowIdx, displayIdx) => {
    const label: BoardRowModel['label'] = rowIdx === 0 ? '前排' : rowIdx === rows - 1 ? '后排' : '中排';
    const isFront = rowIdx === 0;
    const isBack = !isFront && rowIdx === rows - 1;
    const isOffset = displayIdx % 2 === 1;
    const cells: BoardCellModel[] = [];
    for (let col = 0; col < columns; col++) {
      const cellIdx = rowIdx * columns + col;
      cells.push({ cellIndex: cellIdx, unit: unitModels.get(cellIdx) ?? null });
    }
    return { rowIndex: rowIdx, displayIndex: displayIdx, label, isFront, isBack, isOffset, cells };
  });

  const orderNote = rowOrder === 'back_to_front' ? '后排在上 · 前排在下' : '前排在上 · 后排在下';
  const notes: BoardNoteModel[] = [
    { text: orderNote, tone: 'normal' },
    { text: '金框 = 核心棋子', tone: 'normal' },
  ];
  if (hasUnlockCells) notes.push({ text: '「解」= 需解锁（悬停查看条件）', tone: 'normal' });
  if (ignored > 0) notes.push({ text: `已忽略 ${ignored} 条越界或重复的站位数据`, tone: 'warn' });

  return {
    columns,
    rows,
    columnsLabel: `${columns} 列 × ${rows} 行`,
    available: true,
    rowOrder,
    boardRows,
    notes,
    hasUnlockCells,
    ignoredCount: ignored,
    fallbackKind: null,
    fallbackText: null,
  };
}
