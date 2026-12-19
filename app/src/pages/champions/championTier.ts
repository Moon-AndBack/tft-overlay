/**
 * 英雄详情段位口径（英雄页详情与装备页共用）：
 * 默认 ALL（全部段位）；选项直接复用段位下拉（TIER_OPTIONS 首位即 ALL，不再重复拼接）。
 */
import type { SelectOption } from '../../components/ui/SelectField';
import { TIER_OPTIONS } from '../comps/compOptions';

/** 英雄详情默认段位：ALL 表示不按段位筛选（op.gg 全部段位）。 */
export const CHAMPION_DETAIL_DEFAULT_TIER = 'ALL';

/** 英雄详情段位下拉选项：直接复用 TIER_OPTIONS（翡翠及以上，value 保持原始 code，无重复 ALL）。 */
export const CHAMPION_TIER_OPTIONS: readonly SelectOption[] = TIER_OPTIONS;
