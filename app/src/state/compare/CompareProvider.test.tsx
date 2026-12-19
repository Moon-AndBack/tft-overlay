import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { Comp } from '../../types';
import { CompareProvider, MAX_COMPARE, useCompare } from './CompareProvider';

function makeComp(id: string, name = `阵容 ${id}`): Comp {
  return {
    id,
    name,
    tier: 'S',
    rank: 1,
    stats: {
      avgPlacement: 4,
      winRate: 0.1,
      top2Rate: 0.2,
      top4Rate: 0.5,
      pickRate: 0.1,
      count: 100,
      score: 80,
    },
    cost: 24,
    level: 9,
    isReroll: false,
    difficulty: 2,
    teamCode: '',
    units: [],
    flexUnits: [],
    traits: [],
    requirementBadges: [],
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <CompareProvider>{children}</CompareProvider>;
}

describe('CompareProvider', () => {
  it('初始为空，addCompare 深拷贝快照并同步 ids / count', () => {
    const { result } = renderHook(() => useCompare(), { wrapper });
    expect(result.current.list).toEqual([]);
    expect(result.current.ids).toEqual([]);
    expect(result.current.count).toBe(0);
    expect(result.current.inCompare('a')).toBe(false);

    const comp = makeComp('a', '原始名字');
    comp.stats.score = 88;
    const created: { res: ReturnType<typeof result.current.addCompare> | null } = { res: null };
    act(() => {
      created.res = result.current.addCompare(comp);
    });
    expect(created.res).toMatchObject({ ok: true, added: true });
    expect(result.current.count).toBe(1);
    expect(result.current.ids).toEqual(['a']);
    expect(result.current.inCompare('a')).toBe(true);

    comp.name = '已修改';
    comp.stats.score = 1;
    expect(result.current.list[0]?.name).toBe('原始名字');
    expect(result.current.list[0]?.stats.score).toBe(88);

    const returned = created.res?.list ?? [];
    returned.push(makeComp('x'));
    expect(result.current.count).toBe(1);
  });

  it('重复加入返回 already 语义；超过 MAX_COMPARE 返回 full；无效 comp 返回 invalid', () => {
    const { result } = renderHook(() => useCompare(), { wrapper });
    const comp = makeComp('a');
    act(() => {
      result.current.addCompare(comp);
    });
    let dup: ReturnType<typeof result.current.addCompare> | null = null;
    act(() => {
      dup = result.current.addCompare(comp);
    });
    expect(dup).toMatchObject({ ok: true, added: false, already: true, reason: 'already' });
    expect(result.current.count).toBe(1);

    act(() => {
      result.current.addCompare(makeComp('b'));
      result.current.addCompare(makeComp('c'));
    });
    expect(result.current.count).toBe(MAX_COMPARE);
    let full: ReturnType<typeof result.current.addCompare> | null = null;
    act(() => {
      full = result.current.addCompare(makeComp('d'));
    });
    expect(full).toMatchObject({ ok: false, reason: 'full', added: false });
    expect(result.current.count).toBe(3);

    const emptyObj: Comp = JSON.parse('{}');
    let invalid: ReturnType<typeof result.current.addCompare> | null = null;
    act(() => {
      invalid = result.current.addCompare(emptyObj);
    });
    expect(invalid).toMatchObject({ ok: false, reason: 'invalid', added: false });
  });

  it('removeCompare 移除存在项并返回 removed 状态', () => {
    const { result } = renderHook(() => useCompare(), { wrapper });
    act(() => {
      result.current.addCompare(makeComp('a'));
      result.current.addCompare(makeComp('b'));
    });
    let res: ReturnType<typeof result.current.removeCompare> | null = null;
    act(() => {
      res = result.current.removeCompare('a');
    });
    expect(res).toEqual({ ok: true, removed: true, list: [expect.objectContaining({ id: 'b' })] });
    expect(result.current.ids).toEqual(['b']);

    act(() => {
      res = result.current.removeCompare('a');
    });
    expect(res).toEqual({ ok: true, removed: false, list: [expect.objectContaining({ id: 'b' })] });

    act(() => {
      res = result.current.removeCompare('');
    });
    expect(res).toMatchObject({ ok: true, removed: false });
    expect(result.current.count).toBe(1);
  });

  it('toggleCompare 存在则移除、不存在则加入；满 3 个时返回 full', () => {
    const { result } = renderHook(() => useCompare(), { wrapper });
    const a = makeComp('a');
    act(() => {
      result.current.toggleCompare(a);
    });
    expect(result.current.ids).toEqual(['a']);

    let res: ReturnType<typeof result.current.toggleCompare> | null = null;
    act(() => {
      res = result.current.toggleCompare(a);
    });
    expect(res).toMatchObject({ ok: true, removed: true, added: false, list: [] });
    expect(result.current.count).toBe(0);

    act(() => {
      result.current.toggleCompare(makeComp('b'));
      result.current.toggleCompare(makeComp('c'));
      result.current.toggleCompare(makeComp('d'));
    });
    expect(result.current.count).toBe(3);
    act(() => {
      res = result.current.toggleCompare(makeComp('e'));
    });
    expect(res).toMatchObject({ ok: false, reason: 'full', added: false, removed: false });
    expect(result.current.count).toBe(3);

    const invalid: Comp = JSON.parse('null');
    act(() => {
      res = result.current.toggleCompare(invalid);
    });
    expect(res).toMatchObject({ ok: false, reason: 'invalid', added: false, removed: false });
  });

  it('clearCompare 清空并返回空列表', () => {
    const { result } = renderHook(() => useCompare(), { wrapper });
    act(() => {
      result.current.addCompare(makeComp('a'));
    });
    act(() => {
      expect(result.current.clearCompare()).toEqual({ ok: true, list: [] });
    });
    expect(result.current.count).toBe(0);
    expect(result.current.list).toEqual([]);
    expect(result.current.ids).toEqual([]);
    act(() => {
      expect(result.current.clearCompare()).toEqual({ ok: true, list: [] });
    });
  });
});
