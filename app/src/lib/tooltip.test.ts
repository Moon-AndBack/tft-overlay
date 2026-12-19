import { describe, expect, it } from 'vitest';
import {
  TOOLTIP_GAP,
  TOOLTIP_VIEWPORT_MARGIN,
  appendChampionAbility,
  championAbilityTip,
  computeTooltipPosition,
} from './tooltip';
import type { TooltipAnchor } from './tooltip';
import type { Champion } from '../types';

function anchor(overrides: Partial<TooltipAnchor> = {}): TooltipAnchor {
  return { left: 100, top: 100, right: 140, bottom: 134, width: 40, height: 34, ...overrides };
}

function championWithAbility(overrides: Partial<Champion['ability']> = {}): Champion {
  return {
    key: 'CH1',
    name: '艾希',
    cost: 3,
    imageUrl: '',
    traits: [],
    stats: { totalCount: 0, winCount: 0, top4Count: 0, avgPlacement: 0, winRate: 0, top4Rate: 0 },
    ability: { name: '射手的专注', description: '获得 %i:scaleAP% 并攻击', imageUrl: '' },
    role: '',
    unlock: [],
    ...overrides,
  } as Champion;
}

describe('computeTooltipPosition', () => {
  it('默认锚定在下方居中（gap=8）', () => {
    const pos = computeTooltipPosition(anchor(), { width: 100, height: 40 }, { width: 800, height: 600 });
    expect(pos.placement).toBe('bottom');
    expect(pos.left).toBe(70); // 120 - 50
    expect(pos.top).toBe(134 + TOOLTIP_GAP);
  });

  it('左右 clamp 在视口内（留 8px 边距）', () => {
    const leftEdge = computeTooltipPosition(
      anchor({ left: 0, right: 40, width: 40 }),
      { width: 120, height: 30 },
      { width: 800, height: 600 },
    );
    expect(leftEdge.left).toBe(TOOLTIP_VIEWPORT_MARGIN);
    expect(leftEdge.placement).toBe('bottom');

    const rightEdge = computeTooltipPosition(
      anchor({ left: 760, right: 800, width: 40 }),
      { width: 120, height: 30 },
      { width: 800, height: 600 },
    );
    expect(rightEdge.left).toBe(800 - TOOLTIP_VIEWPORT_MARGIN - 120);
  });

  it('底部溢出翻到上方；上下都放不下时仍在上方并夹取', () => {
    const bottomEdge = computeTooltipPosition(
      anchor({ top: 560, bottom: 594, left: 100 }),
      { width: 100, height: 60 },
      { width: 800, height: 600 },
    );
    expect(bottomEdge.placement).toBe('top');
    expect(bottomEdge.top).toBe(560 - TOOLTIP_GAP - 60);

    const tooTall = computeTooltipPosition(
      anchor({ top: 10, bottom: 40, left: 100 }),
      { width: 100, height: 590 },
      { width: 800, height: 600 },
    );
    expect(tooTall.placement).toBe('top');
    expect(tooTall.top).toBe(TOOLTIP_VIEWPORT_MARGIN);
  });
});

describe('championAbilityTip / appendChampionAbility', () => {
  const lookup = (key: string): unknown => (key === 'CH1' ? championWithAbility() : null);

  it('技能段格式：技能：名称 + 清洗后的描述（%i:scaleAP% → 法强加成）', () => {
    expect(championAbilityTip('CH1', lookup)).toBe('技能：射手的专注\n获得 （法强加成） 并攻击');
    expect(appendChampionAbility('艾希 · 核心 · 3星', 'CH1', lookup)).toBe(
      '艾希 · 核心 · 3星\n技能：射手的专注\n获得 （法强加成） 并攻击',
    );
  });

  it('无 key / 无缓存 / 无 ability / 空描述 / 未知占位符清洗后为空 → 退化为原 tooltip', () => {
    expect(championAbilityTip('', lookup)).toBe('');
    expect(championAbilityTip(null, lookup)).toBe('');
    expect(championAbilityTip('MISSING', lookup)).toBe('');
    expect(appendChampionAbility('原提示', 'MISSING', lookup)).toBe('原提示');
    expect(appendChampionAbility('原提示', 'CH1', () => ({ ability: { name: '空', description: '   ' } }))).toBe('原提示');
    expect(appendChampionAbility('原提示', 'CH1', () => ({ ability: { name: '空', description: '%i:unknown%' } }))).toBe('原提示');
    expect(appendChampionAbility('原提示', 'CH1', () => ({ ability: null }))).toBe('原提示');
    expect(appendChampionAbility('原提示', 'CH1', () => null)).toBe('原提示');
  });

  it('lookup 抛错容错；技能名 trim；描述首尾空白去除；保留内部换行', () => {
    const throwing = (): unknown => {
      throw new Error('boom');
    };
    expect(championAbilityTip('CH1', throwing)).toBe('');
    expect(championAbilityTip('X', () => ({ ability: { name: '  技能名  ', description: '  第一行\n第二行  ' } }))).toBe(
      '技能：技能名\n第一行\n第二行',
    );
    expect(championAbilityTip('X', () => ({ ability: { name: '', description: '纯描述' } }))).toBe('技能：\n纯描述');
  });

  it('空基础文本时直接返回技能段', () => {
    expect(appendChampionAbility('', 'CH1', lookup)).toBe('技能：射手的专注\n获得 （法强加成） 并攻击');
  });
});
