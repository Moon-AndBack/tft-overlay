/**
 * 羁绊效果提示纯逻辑（v1.3）：
 * - `style` 为已知且非空的档位样式时视为已激活（源 `Comp.traits[]` 只列出当前阵容已组成的羁绊）；
 * - 按 `trait.count` 在 `levels[]` 中匹配当前档（`count <= 当前人数` 的最大档）与下一档（大于当前人数的最小档）；
 * - 生成多行 tooltip：基础行（名称 · 档位 · 数量）→ 清洗后的简介 → 当前档位（N）：描述 → 下一档（N）：描述。
 * 纯函数、不依赖 React/DOM；旧快照缺 `description`/`levels` 或字段类型异常时按降级处理。
 */
import type { TraitLevel } from '../types';
import { asNumber, asText } from './format';
import { sanitizeGameText } from './gameText';
import { traitStyleLabel } from './tier';

/** 宽松羁绊入参（Trait / TraitRefLike / 旧快照缺字段 / 脏数据均可）。 */
export interface TraitEffectLike {
  name?: unknown;
  count?: unknown;
  style?: unknown;
  description?: unknown;
  levels?: unknown;
}

/** 读取 `levels` 中的有效档位：仅数组内的对象项，`count` 须为有限数值（容错数字字符串），其余跳过。 */
function readLevels(levels: unknown): TraitLevel[] {
  if (!Array.isArray(levels)) return [];
  const out: TraitLevel[] = [];
  for (const item of levels) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const count = asNumber(record.count, Number.NaN);
    if (!Number.isFinite(count)) continue;
    out.push({ count, description: asText(record.description) });
  }
  return out;
}

/** 是否已激活：`style` 为已知档位样式（bronze/silver/gold/prismatic/unique）；空/未知/脏数据 → false。 */
export function isTraitActive(trait: TraitEffectLike | null | undefined): boolean {
  if (!trait || typeof trait !== 'object') return false;
  const style = asText(trait.style).trim();
  return style !== '' && traitStyleLabel(style) !== '';
}

/** 当前档位：`levels` 中 `count <= trait.count` 的最大档（并列取首个）；无匹配/脏数据 → null。 */
export function currentTraitLevel(trait: TraitEffectLike | null | undefined): TraitLevel | null {
  if (!trait || typeof trait !== 'object') return null;
  const count = asNumber(trait.count, 0);
  let best: TraitLevel | null = null;
  for (const level of readLevels(trait.levels)) {
    if (level.count <= count && (best === null || level.count > best.count)) best = level;
  }
  return best;
}

/** 下一档：`levels` 中 `count > trait.count` 的最小档（并列取首个）；无下一档/脏数据 → null。 */
export function nextTraitLevel(trait: TraitEffectLike | null | undefined): TraitLevel | null {
  if (!trait || typeof trait !== 'object') return null;
  const count = asNumber(trait.count, 0);
  let next: TraitLevel | null = null;
  for (const level of readLevels(trait.levels)) {
    if (level.count > count && (next === null || level.count < next.count)) next = level;
  }
  return next;
}

/**
 * 生成羁绊 tooltip 多行文本（`\n` 分隔，配合 GlobalTooltip 的 pre-line 展示）：
 * 1. 基础行：`名称 · 档位label · 数量`（等价旧 TraitChip tip；`countText` 传入时替代数量显示，
 *    传 `''` 时不显示数量，如 `showCount=false`；均缺失按 `Math.round(count)`）；
 * 2. 未激活（或空入参）直接返回基础行；
 * 3. 已激活：清洗后的简介（`sanitizeGameText`，含 `%i:` 占位符替换；空则省略）；
 * 4. 已激活且有 `levels`：`当前档位（N）：清洗后的当前档描述`、`下一档（N）：清洗后的下一档描述`
 *    （空描述省略；清洗后为空的简介/档位不产生空行；全部缺省时退化为基础行）。
 * 档位匹配始终按 `trait.count` 计算（`countText` 仅影响基础行展示，例如对比页共同羁绊 "4/6"）。
 */
export function buildTraitGuideTip(
  trait: TraitEffectLike | null | undefined,
  countText?: string | number | null,
): string {
  const t: TraitEffectLike = trait && typeof trait === 'object' ? trait : {};
  const name = asText(t.name) || '未知羁绊';
  const styleLabel = traitStyleLabel(t.style);
  const countStr =
    countText !== undefined && countText !== null
      ? String(countText)
      : String(Math.round(asNumber(t.count, 0)));
  const base =
    name + (styleLabel ? ` · ${styleLabel}` : '') + (countStr !== '' ? ` · ${countStr}` : '');
  if (!isTraitActive(t)) return base;

  const lines: string[] = [base];
  const description = sanitizeGameText(asText(t.description)).trim();
  if (description) lines.push(description);

  const current = currentTraitLevel(t);
  if (current) {
    const currentDesc = sanitizeGameText(current.description).trim();
    if (currentDesc) lines.push(`当前档位（${current.count}）：${currentDesc}`);
  }
  const next = nextTraitLevel(t);
  if (next) {
    const nextDesc = sanitizeGameText(next.description).trim();
    if (nextDesc) lines.push(`下一档（${next.count}）：${nextDesc}`);
  }
  return lines.join('\n');
}
