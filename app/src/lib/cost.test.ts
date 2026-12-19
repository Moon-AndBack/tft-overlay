import { describe, expect, it, vi } from 'vitest';
import { costClassFor, costTierOf, normalizeCost, resolveCostTier } from './cost';

describe('normalizeCost 费用档归一化', () => {
  it('1–5 费保留原值，先四舍五入', () => {
    expect(normalizeCost(1)).toBe(1);
    expect(normalizeCost(5)).toBe(5);
    expect(normalizeCost(2.4)).toBe(2);
    expect(normalizeCost(2.5)).toBe(3);
    expect(normalizeCost('3')).toBe(3);
    expect(normalizeCost(' 4 ')).toBe(4);
  });

  it('≥7 → 7（棱彩）；6 / 0 / 负数 / 未知 → 0', () => {
    expect(normalizeCost(7)).toBe(7);
    expect(normalizeCost(8)).toBe(7);
    expect(normalizeCost(12)).toBe(7);
    expect(normalizeCost('10')).toBe(7);
    expect(normalizeCost(6)).toBe(0);
    expect(normalizeCost(6.4)).toBe(0);
    expect(normalizeCost(6.5)).toBe(7);
    expect(normalizeCost(0)).toBe(0);
    expect(normalizeCost(-1)).toBe(0);
    expect(normalizeCost(NaN)).toBe(0);
    expect(normalizeCost(Infinity)).toBe(0);
    expect(normalizeCost(null)).toBe(0);
    expect(normalizeCost(undefined)).toBe(0);
    expect(normalizeCost('')).toBe(0);
    expect(normalizeCost('abc')).toBe(0);
  });
});

describe('resolveCostTier 优先级', () => {
  it('先 source 后 fallback', () => {
    expect(resolveCostTier(2, 5)).toBe(2);
    expect(resolveCostTier(0, 3)).toBe(3);
    expect(resolveCostTier(undefined, '4')).toBe(4);
    expect(resolveCostTier(6, 3)).toBe(3);
    expect(resolveCostTier('abc', 7)).toBe(7);
    expect(resolveCostTier(7, 3)).toBe(7);
    expect(resolveCostTier(0, 6)).toBe(0);
    expect(resolveCostTier(null, null)).toBe(0);
    expect(resolveCostTier(undefined)).toBe(0);
  });
});

describe('costTierOf / costClassFor', () => {
  it('原始数字/字符串与对象 cost', () => {
    expect(costTierOf(3)).toBe(3);
    expect(costTierOf('4')).toBe(4);
    expect(costTierOf(6)).toBe(0);
    expect(costTierOf(7)).toBe(7);
    expect(costTierOf({ cost: 5 })).toBe(5);
    expect(costTierOf({ cost: '2' })).toBe(2);
    expect(costTierOf({ cost: 0 })).toBe(0);
    expect(costTierOf(null)).toBe(0);
    expect(costTierOf(undefined)).toBe(0);
  });

  it('cost 缺失/为 0 时用 key || championKey 回退 lookup', () => {
    const lookup = vi.fn((key: string) => (key === 'K' ? { cost: 3 } : key === 'C' ? { cost: 7 } : null));
    expect(costTierOf({ cost: 0, key: 'K' }, lookup)).toBe(3);
    expect(lookup).toHaveBeenCalledWith('K');
    lookup.mockClear();
    expect(costTierOf({ cost: 6, championKey: 'K' }, lookup)).toBe(3);
    expect(lookup).toHaveBeenCalledWith('K');
    lookup.mockClear();
    expect(costTierOf({ cost: 5, key: 'K' }, lookup)).toBe(5);
    expect(lookup).not.toHaveBeenCalled();
    expect(costTierOf({ cost: 0, key: 'C' }, lookup)).toBe(7);
    expect(costTierOf({ cost: 0, key: 'none' }, lookup)).toBe(0);
    expect(costTierOf({ key: '' }, lookup)).toBe(0);
    expect(costTierOf({ cost: 0, key: 'K' })).toBe(0);
  });

  it('lookup 抛错时按 0 处理', () => {
    const lookup = () => {
      throw new Error('boom');
    };
    expect(costTierOf({ key: 'K' }, lookup)).toBe(0);
    expect(costClassFor({ key: 'K' }, lookup)).toBe('');
  });

  it('costClassFor 输出 cost-1..cost-5 / cost-7 或空串', () => {
    expect(costClassFor(1)).toBe('cost-1');
    expect(costClassFor({ cost: 4 })).toBe('cost-4');
    expect(costClassFor({ cost: 5 })).toBe('cost-5');
    expect(costClassFor({ cost: 7 })).toBe('cost-7');
    expect(costClassFor(6)).toBe('');
    expect(costClassFor(0)).toBe('');
    expect(costClassFor({ cost: 0 })).toBe('');
    expect(costClassFor(null)).toBe('');
    expect(costClassFor(undefined)).toBe('');
    expect(costClassFor({ cost: 0, key: 'K' }, () => ({ cost: 3 }))).toBe('cost-3');
    expect(costClassFor({ cost: 0, key: 'K' }, () => ({ cost: 7 }))).toBe('cost-7');
  });
});
