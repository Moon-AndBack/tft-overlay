/**
 * ģ��������ʵʱ���㣨�������� React/DOM����
 * - ��λ��Դ������ board �ϵ����ӣ��� champion key ȥ�أ�ͬһ����ֻ����һ�Σ���
 * - �Ԫ���ݣ�������ͼ��/����/��λ/��ʽ�������Ѽ��ص������б��ۺϣ�ȱʧʱ���˻�Ϊ������Ϣ��
 */
import type { Champion, TraitLevel } from '../../types';
import { asArray, asNumber, asText } from '../../lib/format';
import { currentTraitLevel } from '../../lib/traitEffect';
import type { SimBoard } from './logic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readLevels(levels: unknown): TraitLevel[] {
  if (!Array.isArray(levels)) return [];
  const out: TraitLevel[] = [];
  for (const item of levels) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const count = asNumber(rec.count, Number.NaN);
    if (!Number.isFinite(count)) continue;
    out.push({ count: Math.max(0, Math.floor(count)), description: asText(rec.description) });
  }
  out.sort((a, b) => a.count - b.count);
  return out;
}

function bestLevelThreshold(levels: TraitLevel[], count: number): number | null {
  let best: number | null = null;
  for (const lvl of levels) {
    if (lvl.count <= count && (best === null || lvl.count > best)) best = lvl.count;
  }
  return best;
}

export interface TraitMeta {
  key: string;
  name: string;
  imageUrl: string;
  description: string;
  levels: TraitLevel[];
  /** ��λ��ֵ(count) -> ��ʽ��bronze/silver/gold/prismatic/unique�� */
  styleByCount: Record<string, string>;
}

export interface SimSynergy {
  key: string;
  name: string;
  imageUrl: string;
  count: number;
  /** ��ǰ������Ӧ�ĵ�λ��ʽ��δ����Ϊ ""�� */
  style: string;
  active: boolean;
  description: string;
  levels: TraitLevel[];
}

/** ���������б��ۺ��Ԫ���ݣ�levels/description/imageUrl/styleByCount���� */
export function buildTraitMetaIndex(comps: unknown[]): Map<string, TraitMeta> {
  const map = new Map<string, TraitMeta>();
  for (const raw of asArray<unknown>(comps)) {
    if (!isRecord(raw)) continue;
    const traits = asArray<unknown>(raw.traits);
    for (const t of traits) {
      if (!isRecord(t)) continue;
      const key = asText(t.key).trim();
      const name = asText(t.name).trim();
      const id = key || name;
      if (!id) continue;
      const levels = readLevels(t.levels);
      const description = asText(t.description).trim();
      const imageUrl = asText(t.imageUrl).trim();
      const style = asText(t.style).trim().toLowerCase();
      const count = Math.max(0, Math.floor(asNumber(t.count, 0)));
      const prev = map.get(id);
      if (!prev) {
        const styleByCount: Record<string, string> = {};
        if (style) {
          const lvl = bestLevelThreshold(levels, count);
          styleByCount[String(lvl ?? count)] = style;
        }
        map.set(id, { key: key || id, name: name || id, imageUrl, description, levels, styleByCount });
      } else {
        if (!prev.name && name) prev.name = name;
        if (!prev.imageUrl && imageUrl) prev.imageUrl = imageUrl;
        if (!prev.description && description) prev.description = description;
        if (prev.levels.length === 0 && levels.length > 0) prev.levels = levels;
        if (style) {
          const refLevels = prev.levels.length > 0 ? prev.levels : levels;
          const lvl = bestLevelThreshold(refLevels, count);
          prev.styleByCount[String(lvl ?? count)] = style;
        }
      }
    }
  }
  return map;
}

interface ChampionTraitRef {
  key: string;
  name: string;
  imageUrl: string;
}

function championTraitRefs(champ: Champion): ChampionTraitRef[] {
  const out: ChampionTraitRef[] = [];
  for (const tr of asArray<unknown>(champ.traits)) {
    if (!isRecord(tr)) continue;
    const key = asText(tr.key).trim();
    const name = asText(tr.name).trim();
    const id = key || name;
    if (!id) continue;
    out.push({ key: key || id, name: name || id, imageUrl: asText(tr.imageUrl).trim() });
  }
  return out;
}

function fallbackStyle(levels: TraitLevel[], threshold: number): string {
  if (levels.length === 0) return '';
  const idx = levels.findIndex((l) => l.count === threshold);
  if (idx < 0) return '';
  if (levels.length === 1) return 'unique';
  if (levels.length === 2) return idx === 0 ? 'bronze' : 'gold';
  if (levels.length === 3) return ['bronze', 'silver', 'gold'][idx] ?? 'gold';
  const palette = ['bronze', 'silver', 'gold', 'prismatic'];
  return palette[Math.min(idx, palette.length - 1)] ?? 'prismatic';
}

function styleForCount(meta: TraitMeta | undefined, count: number): string {
  if (!meta) return '';
  const threshold = bestLevelThreshold(meta.levels, count);
  if (threshold === null) return '';
  return meta.styleByCount[String(threshold)] ?? fallbackStyle(meta.levels, threshold);
}

function isActiveSynergy(meta: TraitMeta | undefined, count: number): boolean {
  if (meta && meta.levels.length > 0) {
    return currentTraitLevel({ count, levels: meta.levels }) !== null;
  }
  // ��Ԫ���ݣ��޷��жϵ�λ������ count>0 ʱ����ʾΪδ�����������ʽ����
  return false;
}

/**
 * ������̵�ǰ��������
 * @param board ģ������
 * @param champions Ӣ���б����ṩ ��λkey -> � �Ĺ�ϵ��
 * @param traitMeta �Ԫ������buildTraitMetaIndex�������ṩ�ȼ�/��ʽ/������
 */
export function computeBoardSynergies(
  board: SimBoard,
  champions: readonly Champion[],
  traitMeta: ReadonlyMap<string, TraitMeta>,
): SimSynergy[] {
  const champByKey = new Map<string, Champion>();
  for (const c of champions) {
    if (!c || typeof c !== 'object') continue;
    const key = asText(c.key).trim();
    if (key && !champByKey.has(key)) champByKey.set(key, c);
  }

  // ȥ�أ�ͬһ���� key ֻ����һ�Σ�
  const seenUnits = new Set<string>();
  const counts = new Map<string, { count: number; ref: ChampionTraitRef }>();
  for (const cell of board.cells) {
    if (!cell) continue;
    const unitKey = asText(cell.key).trim();
    const unitName = asText(cell.name).trim();
    const unitId = unitKey || unitName;
    if (!unitId) continue;
    if (seenUnits.has(unitId)) continue;
    seenUnits.add(unitId);

    const champ = unitKey ? champByKey.get(unitKey) : undefined;
    const refs = champ ? championTraitRefs(champ) : [];
    const seenTraitInUnit = new Set<string>();
    for (const ref of refs) {
      const traitId = ref.key || ref.name;
      if (!traitId || seenTraitInUnit.has(traitId)) continue;
      seenTraitInUnit.add(traitId);
      const prev = counts.get(traitId);
      if (prev) {
        prev.count += 1;
        if (!prev.ref.imageUrl && ref.imageUrl) prev.ref.imageUrl = ref.imageUrl;
        if (!prev.ref.name && ref.name) prev.ref.name = ref.name;
      } else {
        counts.set(traitId, { count: 1, ref: { ...ref } });
      }
    }
  }

  const out: SimSynergy[] = [];
  for (const [traitId, entry] of counts.entries()) {
    const meta = traitMeta.get(traitId) ?? (entry.ref.name !== traitId ? traitMeta.get(entry.ref.name) : undefined);
    const levels = meta?.levels ?? [];
    const count = entry.count;
    const active = isActiveSynergy(meta, count);
    const style = styleForCount(meta, count);
    out.push({
      key: traitId,
      name: meta?.name || entry.ref.name || traitId,
      imageUrl: meta?.imageUrl || entry.ref.imageUrl || '',
      count,
      style: active ? style : '',
      active,
      description: meta?.description ?? '',
      levels,
    });
  }

  out.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (b.count !== a.count) return b.count - a.count;
    const aTop = a.levels.length ? a.levels[a.levels.length - 1]!.count : 0;
    const bTop = b.levels.length ? b.levels[b.levels.length - 1]!.count : 0;
    if (bTop !== aTop) return bTop - aTop;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  return out;
}

/** �� board ��λ��ȡ�Ѱ��õ�Ψһ��λ���㣨�� key/name ȥ�أ������ڲ��ԡ� */
export function countUniqueUnits(board: SimBoard): number {
  const seen = new Set<string>();
  let n = 0;
  for (const cell of board.cells) {
    if (!cell) continue;
    const id = asText(cell.key).trim() || asText(cell.name).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    n += 1;
  }
  return n;
}
