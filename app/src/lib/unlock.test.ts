import { describe, expect, it, vi } from 'vitest';
import { unlockListOf, unlockOf, unlockText } from './unlock';

describe('unlockListOf', () => {
  it('只保留非空字符串并逐项 trim', () => {
    expect(unlockListOf(['  条件A ', '条件B', 1, null, undefined, '', '   ', '条件C'])).toEqual(['条件A', '条件B', '条件C']);
  });

  it('非数组返回 []', () => {
    expect(unlockListOf('单个字符串')).toEqual([]);
    expect(unlockListOf(null)).toEqual([]);
    expect(unlockListOf(undefined)).toEqual([]);
    expect(unlockListOf({ 0: 'a', length: 1 })).toEqual([]);
    expect(unlockListOf([])).toEqual([]);
  });
});

describe('unlockOf 优先级', () => {
  it('source.unlock 数组优先（即使为空数组也不回退）', () => {
    expect(unlockOf({ unlock: [' 解锁A ', '解锁B'] })).toEqual(['解锁A', '解锁B']);
    expect(unlockOf({ unlock: [] }, { unlock: ['回退'] })).toEqual([]);
    const lookup = vi.fn(() => ({ unlock: ['缓存'] }));
    expect(unlockOf({ unlock: [], key: 'K' }, { unlock: ['回退'] }, lookup)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
    // 显式数组内只有空白项：仍视为显式存在，不回退
    expect(unlockOf({ unlock: ['  ', 1, null] }, { unlock: ['回退'] }, lookup)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('source 无数组时回退 fallback.unlock；fallback 显式 [] 同样不回退', () => {
    expect(unlockOf({ name: 'x' }, { unlock: ['F1', ' F2 '] })).toEqual(['F1', 'F2']);
    const lookup = vi.fn(() => ({ unlock: ['缓存'] }));
    expect(unlockOf({ name: 'x' }, { unlock: [] }, lookup)).toEqual([]);
    expect(lookup).not.toHaveBeenCalled();
    expect(unlockOf(null, { unlock: ['F'] })).toEqual(['F']);
    expect(unlockOf(undefined, { unlock: ['F'] })).toEqual(['F']);
  });

  it('两者都无数组时经 lookup 按 key/championKey 回退', () => {
    const lookup = vi.fn((key: string) => (key === 'K1' ? { unlock: ['缓存解锁'] } : null));
    expect(unlockOf({ key: 'K1' }, undefined, lookup)).toEqual(['缓存解锁']);
    expect(lookup).toHaveBeenCalledWith('K1');
    lookup.mockClear();
    expect(unlockOf({ championKey: 'K1' }, {}, lookup)).toEqual(['缓存解锁']);
    expect(lookup).toHaveBeenCalledWith('K1');
    lookup.mockClear();
    // source 无 key 时用 fallback 的 key
    expect(unlockOf({}, { key: 'K1' }, lookup)).toEqual(['缓存解锁']);
    expect(lookup).toHaveBeenCalledWith('K1');
    lookup.mockClear();
    // 非数组 unlock 字段不阻断 fallback 数组（数组存在性规则）
    expect(unlockOf({ unlock: '旧格式' }, { unlock: ['回退'] })).toEqual(['回退']);
  });

  it('无 key / lookup 无结果 / 抛错 / 同对象均返回 []', () => {
    expect(unlockOf({}, {}, vi.fn(() => ({ unlock: ['x'] })))).toEqual([]);
    expect(unlockOf({ key: 'K' }, undefined, () => null)).toEqual([]);
    expect(unlockOf({ key: 'K' }, undefined, () => ({ unlock: ['  '] }))).toEqual([]);
    expect(unlockOf({ key: 'K' }, undefined, () => ({ unlock: ['x'] }))).toEqual(['x']);
    // lookup 返回与 source 同一对象：不回退
    const same: { key: string; unlock?: unknown } = { key: 'K' };
    expect(unlockOf(same, undefined, () => same)).toEqual([]);
    // fallback 同对象且无 unlock：走 lookup 仍可用
    const only = { key: 'K' };
    expect(unlockOf(only, only, () => ({ unlock: ['缓存'] }))).toEqual(['缓存']);
    expect(
      unlockOf(
        { key: 'K' },
        undefined,
        () => {
          throw new Error('boom');
        },
      ),
    ).toEqual([]);
    expect(unlockOf(null)).toEqual([]);
    expect(unlockOf(undefined)).toEqual([]);
    expect(unlockOf('str')).toEqual([]);
  });
});

describe('unlockText', () => {
  it('用全角分号连接，非数组返回空串', () => {
    expect(unlockText(['条件A', '条件B'])).toBe('条件A；条件B');
    expect(unlockText(['只有一个'])).toBe('只有一个');
    expect(unlockText([])).toBe('');
    expect(unlockText(null)).toBe('');
    expect(unlockText(undefined)).toBe('');
    expect(unlockText('abc')).toBe('');
  });
});
