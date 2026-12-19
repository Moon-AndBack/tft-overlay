/**
 * 解锁条件解析（与旧版 components 的 unlockListOf / unlockOf 行为对齐）。
 */
import { asText } from './format';

/** 按 key 查找英雄/单位缓存的回调（source 与 fallback 均无 unlock 数组时使用）。 */
export type UnlockLookup = (key: string) => unknown;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** 只保留非空字符串（逐项 trim），非数组返回 []。 */
export function unlockListOf(value: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(value)) return out;
  for (const item of value) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) out.push(text);
    }
  }
  return out;
}

/**
 * 解析解锁条件：
 * 1. source.unlock 显式存在（数组，包含 []）→ 直接使用，不再回退；
 * 2. 否则 fallback.unlock 显式存在（数组，包含 []）→ 使用；
 * 3. 否则（可选）用 source/fallback 的 key || championKey 经 lookup 回退；
 * 4. 都没有 → []。
 */
export function unlockOf(source: unknown, fallback?: unknown, lookup?: UnlockLookup): string[] {
  const src = isRecord(source) ? source : null;
  const fb = isRecord(fallback) ? fallback : null;
  if (src && Array.isArray(src.unlock)) return unlockListOf(src.unlock);
  if (fb && fb !== src && Array.isArray(fb.unlock)) return unlockListOf(fb.unlock);
  if (typeof lookup === 'function') {
    const key = asText(src?.key) || asText(src?.championKey) || asText(fb?.key) || asText(fb?.championKey);
    if (key) {
      let ref: unknown = null;
      try {
        ref = lookup(key);
      } catch {
        ref = null;
      }
      if (ref && ref !== source && ref !== fallback && isRecord(ref) && Array.isArray(ref.unlock)) {
        return unlockListOf(ref.unlock);
      }
    }
  }
  return [];
}

/** 解锁条件文本：用全角分号 '；' 连接；非数组返回 ''。 */
export function unlockText(list: unknown): string {
  return Array.isArray(list) ? list.join('；') : '';
}
