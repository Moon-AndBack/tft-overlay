/**
 * Tooltip 纯逻辑：
 * - 自绘浮层定位计算：锚点下方居中、底部溢出翻到上方、左右 8px 边距 clamp；
 * - 英雄技能 tooltip 文本：从英雄缓存的 ability 取名称/描述，描述经 sanitizeGameText 清洗，
 *   无 ability / 空描述时退化为原 tooltip。
 */
import { dataCache } from './dataCache';
import { asText } from './format';
import { sanitizeGameText } from './gameText';

export interface TooltipAnchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TooltipSize {
  width: number;
  height: number;
}

export interface TooltipViewport {
  width: number;
  height: number;
}

export interface TooltipPosition {
  left: number;
  top: number;
  placement: 'top' | 'bottom';
}

export const TOOLTIP_GAP = 8;
export const TOOLTIP_VIEWPORT_MARGIN = 8;

/**
 * 计算 fixed 浮层坐标：默认在锚点下方居中（gap=8），底部溢出则翻到上方，
 * 水平方向 clamp 到视口内并保留 8px 边距；上下都放不下时仍翻到上方并夹取。
 */
export function computeTooltipPosition(
  anchor: TooltipAnchor,
  tipSize: TooltipSize,
  viewport: TooltipViewport,
): TooltipPosition {
  const margin = TOOLTIP_VIEWPORT_MARGIN;
  const gap = TOOLTIP_GAP;
  const maxLeft = Math.max(margin, viewport.width - margin - tipSize.width);
  const centered = anchor.left + anchor.width / 2 - tipSize.width / 2;
  const left = Math.min(Math.max(centered, margin), maxLeft);

  let top = anchor.bottom + gap;
  let placement: TooltipPosition['placement'] = 'bottom';
  if (top + tipSize.height > viewport.height - margin) {
    placement = 'top';
    const above = anchor.top - gap - tipSize.height;
    const maxTop = Math.max(margin, viewport.height - margin - tipSize.height);
    top = Math.min(Math.max(above, margin), maxTop);
  }
  return { left: Math.round(left), top: Math.round(top), placement };
}

/** 英雄/单位查找回调（可注入以便测试；默认 dataCache.lookupChampion）。 */
export type AbilityLookup = (key: string) => unknown;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readAbility(champion: unknown): { name: string; description: string } | null {
  if (!isRecord(champion)) return null;
  const ability: unknown = Reflect.get(champion, 'ability');
  if (!isRecord(ability)) return null;
  const name = asText(Reflect.get(ability, 'name')).trim();
  const description = sanitizeGameText(Reflect.get(ability, 'description')).trim();
  if (!description) return null;
  return { name, description };
}

/**
 * 英雄技能 tooltip 段：`技能：{name}\n{清洗后的描述}`；
 * 无 key / 无缓存 / 无 ability / 清洗后描述为空 → ''。
 */
export function championAbilityTip(key: unknown, lookup: AbilityLookup = dataCache.lookupChampion): string {
  const k = asText(key).trim();
  if (!k) return '';
  let champion: unknown = null;
  try {
    champion = lookup(k);
  } catch {
    champion = null;
  }
  const ability = readAbility(champion);
  if (!ability) return '';
  return `技能：${ability.name}\n${ability.description}`;
}

/**
 * 在已有 tooltip 文本后追加技能段（`base\n技能：...\n描述`）；
 * 无技能段时原样返回 base（保持旧文案，不影响既有断言与无缓存退化）。
 */
export function appendChampionAbility(
  baseTip: string,
  key: unknown,
  lookup: AbilityLookup = dataCache.lookupChampion,
): string {
  const extra = championAbilityTip(key, lookup);
  if (!extra) return baseTip;
  return baseTip ? `${baseTip}\n${extra}` : extra;
}
