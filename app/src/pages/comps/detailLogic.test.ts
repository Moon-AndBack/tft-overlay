import { describe, expect, it } from 'vitest';
import { asAugmentLike, fmtCount, fmtDelta, fmtPercent, fmtPlacement, hasAugments, hasList, pickSubline } from './detailLogic';

describe('detailLogic', () => {
  it('formats percent/count/placement/delta with guards', () => {
    expect(fmtPercent(0.256)).toBe('25.6%');
    expect(fmtPercent(12)).toBe('12.0%');
    expect(fmtPercent(undefined)).toBeNull();
    expect(fmtCount(1234.4)).toBe('1234');
    expect(fmtPlacement(4.126)).toBe('4.13');
    expect(fmtDelta(0.23)).toBe('+0.23');
    expect(fmtDelta(-0.1)).toBe('-0.10');
    expect(fmtDelta(0)).toBe('0.00');
  });

  it('detects non-empty lists and augment groups', () => {
    expect(hasList([1])).toBe(true);
    expect(hasList([])).toBe(false);
    expect(hasList(undefined)).toBe(false);
    expect(hasAugments({ silver: [], gold: [], prismatic: [] })).toBe(false);
    expect(hasAugments({ silver: [{ name: 'A' }], gold: [], prismatic: [] })).toBe(true);
  });

  it('parses augment-like unknown values defensively', () => {
    expect(asAugmentLike(null)).toBeNull();
    expect(asAugmentLike({})).toBeNull();
    expect(asAugmentLike({ name: '符文A', avgPlacement: 3.9, count: 100, share: 0.2, delta: -0.15 })).toMatchObject({
      name: '符文A',
      avgPlacement: 3.9,
      count: 100,
      share: 0.2,
      delta: -0.15,
    });
  });

  it('builds item pick subline from available fields', () => {
    expect(pickSubline({ delta: -0.12, holdRate: 0.44, count: 321, avgPlacement: 3.88 })).toEqual([
      '名次Δ -0.12',
      '持有率 44.0%',
      '局数 321',
      '均名 3.88',
    ]);
    expect(pickSubline({ holdText: '50%' })).toEqual(['50%']);
  });
});
