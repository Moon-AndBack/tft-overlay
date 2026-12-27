import { describe, expect, it } from 'vitest';
import type { CompPatchOption } from '../../types';
import {
  LATEST_PATCH_CHOICE,
  TIER_OPTIONS,
  TIER_VALUES,
  findPatchChoice,
  patchChoices,
} from './compOptions';
import {
  CHAMPION_DETAIL_DEFAULT_TIER,
  CHAMPION_TIER_OPTIONS,
} from '../champions/championTier';

const EXPECTED_TIER_OPTIONS: Array<[string, string]> = [
  ['ALL', '全部段位'],
  ['CHALLENGER', '王者'],
  ['GRANDMASTER+', '宗师+'],
  ['GRANDMASTER', '宗师'],
  ['MASTER+', '大师+'],
  ['MASTER', '大师'],
  ['DIAMOND+', '钻石+'],
  ['DIAMOND', '钻石'],
  ['EMERALD+', '翡翠+'],
  ['EMERALD', '翡翠'],
];

describe('段位选项（只保留翡翠及以上）', () => {
  it('TIER_OPTIONS 共 10 项，value / 中文 label 与顺序逐项对齐', () => {
    expect(TIER_OPTIONS).toHaveLength(10);
    expect(TIER_OPTIONS.map((o) => [o.value, o.label])).toEqual(EXPECTED_TIER_OPTIONS);
  });

  it('不含铂金及以下段位', () => {
    const values = TIER_OPTIONS.map((o) => o.value);
    for (const lower of [
      'PLATINUM+',
      'PLATINUM',
      'GOLD+',
      'GOLD',
      'SILVER+',
      'SILVER',
      'BRONZE+',
      'BRONZE',
      'IRON+',
      'IRON',
      'UNRANKED',
    ]) {
      expect(values).not.toContain(lower);
    }
  });

  it('value 与 TIER_VALUES 一致、无重复、首位 ALL 末位 EMERALD；无 UNRANKED+ / CHALLENGER+', () => {
    expect(TIER_OPTIONS.map((o) => o.value)).toEqual([...TIER_VALUES]);
    const values = TIER_OPTIONS.map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values[0]).toBe('ALL');
    expect(values[values.length - 1]).toBe('EMERALD');
    expect(values).not.toContain('UNRANKED+');
    expect(values).not.toContain('CHALLENGER+');
    expect(TIER_VALUES).toHaveLength(10);
  });

  it('每个选项都有非空中文 label（不含裸英文 code）', () => {
    for (const opt of TIER_OPTIONS) {
      expect(opt.label.length).toBeGreaterThan(0);
      expect(opt.label).not.toBe(opt.value);
      expect(/[A-Za-z]/.test(opt.label)).toBe(false);
    }
  });
});

describe('补丁下拉选项', () => {
  const PATCHES: CompPatchOption[] = [
    { patch: '19.2', version: '19.2', runId: 'run-2', active: true },
    { patch: '19.1', version: '19.1c', runId: 'run-1', active: false },
    { patch: '19.0', version: '19.0', runId: null, active: false },
    { patch: '19.1 重复', version: '19.1c', runId: 'run-1', active: false },
    { patch: '', version: null, runId: null, active: false },
  ];

  it('首项最新补丁 + 历史补丁（跳过 active / 空项 / 重复，value 用 runId 回退 version）', () => {
    expect(patchChoices(PATCHES).map((o) => [o.value, o.label, o.version, o.runId])).toEqual([
      ['', '最新补丁', '', ''],
      ['run-1', '19.1', '19.1c', 'run-1'],
      ['19.0', '19.0', '19.0', ''],
    ]);
  });

  it('缺失 / 非数组 / 脏条目容错，仅返回最新补丁', () => {
    expect(patchChoices()).toEqual([LATEST_PATCH_CHOICE]);
    expect(patchChoices(null)).toEqual([LATEST_PATCH_CHOICE]);
    expect(patchChoices([null, 'x', {}] as unknown as CompPatchOption[])).toEqual([
      LATEST_PATCH_CHOICE,
    ]);
  });

  it('findPatchChoice 按 value 命中，未命中回退最新补丁', () => {
    const choices = patchChoices(PATCHES);
    expect(findPatchChoice(choices, 'run-1')).toMatchObject({ version: '19.1c', runId: 'run-1' });
    expect(findPatchChoice(choices, '19.0')).toMatchObject({ version: '19.0', runId: '' });
    expect(findPatchChoice(choices, 'missing')).toBe(LATEST_PATCH_CHOICE);
    expect(findPatchChoice([], 'x')).toBe(LATEST_PATCH_CHOICE);
  });
});

describe('英雄详情段位选项复用同一列表', () => {
  it('CHAMPION_TIER_OPTIONS 直接复用 TIER_OPTIONS（10 项、无重复 ALL）', () => {
    expect(CHAMPION_TIER_OPTIONS).toBe(TIER_OPTIONS);
    expect(CHAMPION_TIER_OPTIONS).toHaveLength(10);
    const alls = CHAMPION_TIER_OPTIONS.filter((o) => o.value === 'ALL');
    expect(alls).toEqual([{ value: 'ALL', label: '全部段位' }]);
    expect(CHAMPION_TIER_OPTIONS[0]).toEqual({ value: 'ALL', label: '全部段位' });
  });

  it('CHAMPION_DETAIL_DEFAULT_TIER 保持 ALL', () => {
    expect(CHAMPION_DETAIL_DEFAULT_TIER).toBe('ALL');
  });
});
