import { describe, expect, it } from 'vitest';
import {
  TIER_ORDER,
  groupUnitsByRole,
  roleGroup,
  roleKey,
  tierClass,
  tierKey,
  tierLabel,
  tierRank,
  traitStyleClass,
  traitStyleLabel,
} from './tier';

describe('tier 分级工具', () => {
  it('TIER_ORDER 顺序为 OP→S→A→B→C→D', () => {
    expect(TIER_ORDER).toEqual(['OP', 'S', 'A', 'B', 'C', 'D']);
  });

  it('tierKey 大小写/空白容错，未知与空返回空串', () => {
    expect(tierKey('op')).toBe('OP');
    expect(tierKey(' Op ')).toBe('OP');
    expect(tierKey('s')).toBe('S');
    expect(tierKey(' a ')).toBe('A');
    expect(tierKey('D')).toBe('D');
    expect(tierKey('X')).toBe('');
    expect(tierKey('')).toBe('');
    expect(tierKey('  ')).toBe('');
    expect(tierKey(null)).toBe('');
    expect(tierKey(undefined)).toBe('');
    expect(tierKey(1)).toBe('');
  });

  it('tierLabel / tierClass / tierRank', () => {
    expect(tierLabel('s')).toBe('S');
    expect(tierLabel('x')).toBe('—');
    expect(tierLabel(null)).toBe('—');
    expect(tierClass('OP')).toBe('tier-op');
    expect(tierClass('S')).toBe('tier-s');
    expect(tierClass(' d ')).toBe('tier-d');
    expect(tierClass('x')).toBe('tier-none');
    expect(tierClass(null)).toBe('tier-none');
    expect(tierRank('OP')).toBe(0);
    expect(tierRank('S')).toBe(1);
    expect(tierRank('A')).toBe(2);
    expect(tierRank('D')).toBe(5);
    expect(tierRank('X')).toBe(99);
    expect(tierRank(null)).toBe(99);
  });

  it('traitStyleClass / traitStyleLabel', () => {
    expect(traitStyleClass('bronze')).toBe('trait-style-bronze');
    expect(traitStyleClass(' SILVER ')).toBe('trait-style-silver');
    expect(traitStyleClass('gold')).toBe('trait-style-gold');
    expect(traitStyleClass('prismatic')).toBe('trait-style-prismatic');
    expect(traitStyleClass('unique')).toBe('trait-style-unique');
    expect(traitStyleClass('unknown')).toBe('trait-style-none');
    expect(traitStyleClass(null)).toBe('trait-style-none');
    expect(traitStyleLabel('bronze')).toBe('青铜');
    expect(traitStyleLabel('gold')).toBe('黄金');
    expect(traitStyleLabel('prismatic')).toBe('棱彩');
    expect(traitStyleLabel('unique')).toBe('独特');
    expect(traitStyleLabel('unknown')).toBe('');
    expect(traitStyleLabel(undefined)).toBe('');
  });

  it('roleKey / roleGroup 把 cap 与未知归入 other', () => {
    expect(roleKey('carry')).toBe('carry');
    expect(roleKey(' TANK ')).toBe('tank');
    expect(roleKey('cap')).toBe('other');
    expect(roleKey('other')).toBe('other');
    expect(roleKey('unknown')).toBe('other');
    expect(roleKey(null)).toBe('other');
    expect(roleGroup('carry')).toBe('carry');
    expect(roleGroup('cap')).toBe('other');
    expect(roleGroup(undefined)).toBe('other');
  });
});

describe('groupUnitsByRole', () => {
  it('按 carry / tank / other 分组并保持组内顺序', () => {
    const units = [
      { id: 'o1', role: 'other' },
      { id: 'c1', role: 'carry' },
      { id: 'cap', role: 'cap' },
      { id: 't1', role: 'tank' },
      { id: 'c2', role: 'carry' },
      { id: 'noRole' },
    ];
    const groups = groupUnitsByRole(units);
    expect(groups.map((g) => g.key)).toEqual(['carry', 'tank', 'other']);
    expect(groups[0]).toMatchObject({ key: 'carry', label: '核心输出' });
    expect(groups[0].units.map((u) => u.id)).toEqual(['c1', 'c2']);
    expect(groups[1]).toMatchObject({ key: 'tank', label: '前排坦克' });
    expect(groups[1].units.map((u) => u.id)).toEqual(['t1']);
    expect(groups[2]).toMatchObject({ key: 'other', label: '功能位 / 其他' });
    expect(groups[2].units.map((u) => u.id)).toEqual(['o1', 'cap', 'noRole']);
  });

  it('空组不返回，非数组返回 []，非对象条目忽略', () => {
    expect(groupUnitsByRole([{ role: 'tank' }])).toHaveLength(1);
    expect(groupUnitsByRole([])).toEqual([]);
    expect(groupUnitsByRole(null)).toEqual([]);
    expect(groupUnitsByRole(undefined)).toEqual([]);
    const dirty = [null, undefined, { role: 'carry', id: 'a' }, null] as ({ role?: string; id?: string } | null | undefined)[];
    const groups = groupUnitsByRole(dirty);
    expect(groups).toHaveLength(1);
    expect(groups[0].units.map((u) => u.id)).toEqual(['a']);
  });
});
