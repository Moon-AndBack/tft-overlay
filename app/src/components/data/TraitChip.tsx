import type { Trait, TraitLevel } from '../../types';
import { asNumber, asText } from '../../lib/format';
import { traitStyleClass } from '../../lib/tier';
import { buildTraitGuideTip } from '../../lib/traitEffect';
import { SafeImg } from '../ui/SafeImg';

/** 宽松羁绊入参（Champion.traits 的 TraitRef 也满足；description/levels 为 v1.3 可选追加）。 */
export interface TraitRefLike {
  key?: string;
  name?: string;
  imageUrl?: string;
  count?: number;
  style?: string;
  description?: string;
  levels?: TraitLevel[];
}

export interface TraitChipProps {
  trait: Trait | TraitRefLike;
  countText?: string | number;
  showCount?: boolean;
  className?: string;
}

/**
 * 羁绊 chip：trait-chip + trait-style-*；图标 SafeImg + 名称 + 计数。
 * 悬停/聚焦由 GlobalTooltip 接管 `data-tooltip`（多行：名称 · 档位 · 数量 / 简介 / 当前档位 / 下一档；
 * 未激活或旧快照缺 description/levels 时退化为单行基础提示）。
 */
export function TraitChip({ trait, countText, showCount = true, className }: TraitChipProps) {
  const t: TraitRefLike = trait ?? {};
  const name = asText(t.name) || '未知羁绊';
  const styleClass = traitStyleClass(t.style);
  const countStr = countText !== undefined && countText !== null ? String(countText) : String(Math.round(asNumber(t.count, 0)));
  const withCount = showCount !== false && countStr !== '';
  // showCount=false 时传空串隐藏数量，其余情况沿用原 countText（undefined 则由 buildTraitGuideTip 取 trait.count）。
  const tip = buildTraitGuideTip(t, showCount !== false ? countText : '');
  const classes = ['trait-chip', styleClass, className].filter(Boolean).join(' ');

  return (
    <span className={classes} data-tooltip={tip}>
      <SafeImg src={t.imageUrl} alt={name} className="trait-icon" />
      <span className="trait-name">{name}</span>
      {withCount ? <span className="trait-count">{countStr}</span> : null}
    </span>
  );
}
