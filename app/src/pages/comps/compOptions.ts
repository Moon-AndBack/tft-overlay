/**
 * 阵容页 / 英雄详情 / 装备页共用的筛选下拉选项。
 * 段位只保留翡翠及以上（ALL 为全部段位聚合项，首位）；value 保持 API 原始英文 code。
 */
import type { SelectOption } from '../../components/ui/SelectField';
import { regionLabel, tierLabel, windowLabel } from '../../lib/labels';

/**
 * 段位下拉取值顺序（沿用 op.gg 顺序，只保留翡翠及以上）：
 * ALL → CHALLENGER → 各 X+ / X 成对 → EMERALD；没有 UNRANKED+ / CHALLENGER+。
 */
export const TIER_VALUES = [
  'ALL',
  'CHALLENGER',
  'GRANDMASTER+',
  'GRANDMASTER',
  'MASTER+',
  'MASTER',
  'DIAMOND+',
  'DIAMOND',
  'EMERALD+',
  'EMERALD',
] as const;

/** 下拉选项文案统一来自 lib/labels.ts 的 tierLabel（value 保持 API 原始英文 code）。 */
export const TIER_OPTIONS: readonly SelectOption[] = TIER_VALUES.map((value) => ({
  value,
  label: tierLabel(value),
}));

export const WINDOW_OPTIONS: readonly SelectOption[] = [
  { value: '24', label: windowLabel('24') },
  { value: '48', label: windowLabel('48') },
  { value: '72', label: windowLabel('72') },
];

export const REGION_OPTIONS: readonly SelectOption[] = [
  { value: 'global', label: regionLabel('global') },
  { value: 'kr', label: regionLabel('kr') },
  { value: 'na', label: regionLabel('na') },
  { value: 'euw', label: regionLabel('euw') },
  { value: 'jp', label: regionLabel('jp') },
  { value: 'tw', label: regionLabel('tw') },
];
