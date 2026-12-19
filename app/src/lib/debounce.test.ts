import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { debounce } from './debounce';

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('等待期内多次调用只执行最后一次参数', () => {
    const calls: string[] = [];
    const fn = vi.fn((value: string) => {
      calls.push(value);
    });
    const d = debounce(fn, 100);
    d('a');
    d('b');
    vi.advanceTimersByTime(99);
    expect(fn).not.toHaveBeenCalled();
    d('c');
    vi.advanceTimersByTime(99);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['c']);
  });

  it('立即触发前未调用，触发后可开始新一轮', () => {
    const fn = vi.fn((a: number, b: string) => `${a}-${b}`);
    const d = debounce(fn, 50);
    d(1, 'x');
    vi.advanceTimersByTime(50);
    expect(fn).toHaveBeenCalledWith(1, 'x');
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    d(2, 'y');
    vi.advanceTimersByTime(50);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(2, 'y');
  });

  it('默认等待 200ms；非数字 wait 也回退 200ms', () => {
    const fn = vi.fn();
    const d1 = debounce(fn);
    d1();
    vi.advanceTimersByTime(199);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);

    const d2 = debounce(fn, Number('not-a-number'));
    d2();
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('cancel 取消待执行调用并清空参数，之后可重新调度', () => {
    const fn = vi.fn((value: string) => value);
    const d = debounce(fn, 100);
    d('first');
    d.cancel();
    vi.advanceTimersByTime(500);
    expect(fn).not.toHaveBeenCalled();
    d.cancel();
    d('second');
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('second');
  });

  it('flush 立即执行挂起调用且不重复执行；无挂起时为空操作', () => {
    const fn = vi.fn((value: string) => value);
    const d = debounce(fn, 100);
    d.flush();
    expect(fn).not.toHaveBeenCalled();
    d('now');
    d('latest');
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('latest');
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('保留调用时的 this 上下文', () => {
    const ctx = { tag: 'ctx' };
    const seen: string[] = [];
    const d = debounce(function (this: unknown, value: number) {
      seen.push(this === ctx ? `ctx:${value}` : 'other');
    }, 30);
    d.call(ctx, 7);
    vi.advanceTimersByTime(30);
    expect(seen).toEqual(['ctx:7']);
  });
});
