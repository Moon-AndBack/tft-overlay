import type { CompItemPick, CompRecommendedAugments, ItemRef, Unit } from '../../types';
import { asNumber, asText } from '../../lib/format';

export interface AugmentLike {
  key: string;
  name: string;
  imageUrl: string;
  avgPlacement: number | null;
  count: number | null;
  share: number | null;
  delta: number | null;
  tier: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readNum(rec: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const raw = rec[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  }
  return null;
}

function readText(rec: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const raw = rec[key];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
  }
  return '';
}

export function asAugmentLike(value: unknown): AugmentLike | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const name = readText(rec, ['name', 'augmentName', 'title']);
  const key = readText(rec, ['key', 'augmentKey', 'id']) || name;
  if (!name && !key) return null;
  return {
    key,
    name: name || key,
    imageUrl: readText(rec, ['imageUrl', 'icon', 'image']),
    avgPlacement: readNum(rec, ['avgPlacement', 'averagePlacement', 'avg']),
    count: readNum(rec, ['count', 'games', 'sampleN']),
    share: readNum(rec, ['share', 'pickRate', 'rate']),
    delta: readNum(rec, ['delta', 'placementDelta', 'avgPlacementDelta']),
    tier: readText(rec, ['tier', 'quality']),
  };
}

export function hasList<T>(value: T[] | undefined | null): value is T[] {
  return Array.isArray(value) && value.length > 0;
}

export function hasAugments(aug: CompRecommendedAugments | undefined | null): boolean {
  if (!aug) return false;
  return hasList(aug.silver) || hasList(aug.gold) || hasList(aug.prismatic);
}

export function fmtPercent(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const ratio = Math.abs(value) <= 1 ? value * 100 : value;
  const digits = Math.abs(ratio) >= 10 ? 1 : 1;
  return `${ratio.toFixed(digits)}%`;
}

export function fmtPlacement(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value.toFixed(2);
}

export function fmtCount(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const n = Math.round(value);
  return String(n);
}

export function fmtDelta(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}`;
}

export function fmtMaybeNumber(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function unitName(unit: Unit | undefined | null): string {
  if (!unit) return '未知单位';
  return asText(unit.name) || asText(unit.key) || '未知单位';
}

export function itemName(item: ItemRef | undefined | null): string {
  if (!item) return '未知装备';
  return asText(item.name) || asText(item.key) || '未知装备';
}

export function pickLabel(pick: CompItemPick): string {
  if (pick.item) return itemName(pick.item);
  if (pick.itemCategory) return pick.itemCategory;
  return '未知装备';
}

export function pickSubline(pick: CompItemPick): string[] {
  const parts: string[] = [];
  const delta = fmtDelta(pick.delta);
  if (delta) parts.push(`名次Δ ${delta}`);
  const hold = fmtPercent(pick.holdRate);
  if (hold) parts.push(`持有率 ${hold}`);
  const count = fmtCount(pick.count);
  if (count) parts.push(`局数 ${count}`);
  const avg = fmtPlacement(pick.avgPlacement);
  if (avg) parts.push(`均名 ${avg}`);
  if (!parts.length && pick.holdText) parts.push(pick.holdText);
  if (!parts.length && pick.deltaText) parts.push(pick.deltaText);
  return parts;
}

export function nonEmptyText(value: unknown): string | null {
  const text = asText(value);
  return text || null;
}

export function asFiniteNumber(value: unknown): number | null {
  const n = asNumber(value, Number.NaN);
  return Number.isFinite(n) ? n : null;
}
