/**
 * 阵容页 / 英雄详情 / 装备页共用的筛选下拉选项。
 * 段位只保留翡翠及以上（ALL 为全部段位聚合项，首位）；value 保持 API 原始英文 code。
 */
import type { SelectOption } from '../../components/ui/SelectField';
import type { CompPatchOption } from '../../types';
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

/** 补丁下拉选项：在 SelectOption 基础上携带调用 opgg_comps 需要的 version / runId。 */
export interface PatchChoice extends SelectOption {
  version: string;
  runId: string;
}

/** 首项「最新补丁」：值为 ''，不传 version / runId。 */
export const LATEST_PATCH_CHOICE: PatchChoice = {
  value: '',
  label: '最新补丁',
  version: '',
  runId: '',
};

function patchText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 由 meta.patches 生成补丁下拉选项：
 * 首项「最新补丁」+ 各历史补丁（跳过 active 当前补丁与无 version/runId 的空条目，按 runId/version 去重）。
 * 选项 value 用 runId（唯一快照 id），缺失时回退 version。
 */
export function patchChoices(patches?: readonly CompPatchOption[] | null): PatchChoice[] {
  const out: PatchChoice[] = [LATEST_PATCH_CHOICE];
  const list: readonly unknown[] = Array.isArray(patches) ? patches : [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (raw === null || typeof raw !== 'object') continue;
    const entry = raw as Partial<CompPatchOption>;
    if (entry.active === true) continue;
    const version = patchText(entry.version);
    const runId = patchText(entry.runId);
    if (!version && !runId) continue;
    const value = runId || version;
    if (seen.has(value)) continue;
    seen.add(value);
    const patch = patchText(entry.patch) || version || runId;
    out.push({ value, label: patch, version, runId });
  }
  return out;
}

/** 按下拉值查找补丁选项；未命中回退「最新补丁」。 */
export function findPatchChoice(choices: readonly PatchChoice[], value: string): PatchChoice {
  return choices.find((choice) => choice.value === value) ?? LATEST_PATCH_CHOICE;
}
