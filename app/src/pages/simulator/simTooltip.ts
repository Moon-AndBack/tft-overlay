import { dataCache } from '../../lib/dataCache';
import { asText } from '../../lib/format';
import { sanitizeGameText } from '../../lib/gameText';
import { appendChampionAbility } from '../../lib/tooltip';

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object';
}

function traitNamesFromChampion(champ: unknown): string[] {
  if (!isRecord(champ)) return [];
  const traits = champ.traits;
  if (!Array.isArray(traits)) return [];
  const out: string[] = [];
  for (const t of traits) {
    if (!isRecord(t)) continue;
    const name = asText(t.name).trim();
    if (name) out.push(name);
  }
  return out;
}

export function championCostLabel(cost: unknown): string {
  const n = Math.round(typeof cost === 'number' ? cost : Number(cost));
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n > 5) return `${n}费`;
  return `${n}费`;
}

/** 模拟页英雄 tooltip：中文名 + 费用 + 羁绊 + 技能（无则优雅降级）。 */
export function buildSimChampionTooltip(params: {
  name: unknown;
  cost?: unknown;
  key?: unknown;
  traits?: unknown;
  star?: unknown;
}): string {
  const name = asText(params.name).trim() || '未知棋子';
  const cost = championCostLabel(params.cost);
  const starNum = Math.floor(typeof params.star === 'number' ? params.star : Number(params.star));
  const star = Number.isFinite(starNum) && starNum >= 2 && starNum <= 3 ? ` ${starNum}星` : '';
  const meta = [cost, star.trim()].filter(Boolean).join(' · ');
  const head = meta ? `${name}（${meta}）` : name;

  let traitNames: string[] = [];
  if (Array.isArray(params.traits)) {
    for (const t of params.traits) {
      if (isRecord(t)) {
        const tn = asText(t.name).trim();
        if (tn) traitNames.push(tn);
      } else {
        const tn = asText(t).trim();
        if (tn) traitNames.push(tn);
      }
    }
  }
  if (!traitNames.length) {
    const key = asText(params.key).trim();
    if (key) {
      traitNames = traitNamesFromChampion(dataCache.lookupChampion(key));
    }
  }

  const base = traitNames.length ? `${head}\n羁绊：${traitNames.join(' / ')}` : head;
  return appendChampionAbility(base, params.key);
}

/** 模拟页装备 tooltip：中文名 + 属性 + 效果（无则优雅降级）。 */
export function buildSimItemTooltip(item: unknown): string {
  if (!isRecord(item)) return '';
  const name = asText(item.name).trim() || asText(item.key).trim() || '未知装备';
  const statDesc = sanitizeGameText(asText(item.statDescription)).trim();
  const desc = sanitizeGameText(asText(item.description)).trim();
  const lines: string[] = [name];
  if (statDesc) lines.push(`属性：${statDesc}`);
  if (desc) lines.push(`效果：${desc}`);
  if (lines.length === 1) {
    const key = asText(item.key).trim();
    if (key && key !== name) lines.push(`ID：${key}`);
  }
  return lines.join('\n');
}
