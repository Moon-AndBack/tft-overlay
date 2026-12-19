import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  currentMonitorWorkArea,
  enterPeek,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  onPeekExpanded,
  setMinSizeLogical,
  setSizeLogical,
  settingsGet,
  settingsSet,
  windowIsMinimized,
  windowOuterPosition,
  windowOuterSize,
} from '../api';
import { ToastProvider } from '../state/toast/ToastProvider';
import { useWindowChrome } from './useWindowChrome';

const slideWindowYMock = vi.hoisted(() => vi.fn(async () => 'completed' as const));
vi.mock('./windowSlideTween', () => ({ slideWindowY: slideWindowYMock }));

vi.mock('../api', () => ({
  getWindow: vi.fn(),
  innerLogicalSize: vi.fn(),
  setSizeLogical: vi.fn(),
  setMinSizeLogical: vi.fn(),
  closeWindow: vi.fn(),
  isAlwaysOnTopWindow: vi.fn(),
  setAlwaysOnTopWindow: vi.fn(),
  windowOuterPosition: vi.fn(),
  windowOuterSize: vi.fn(),
  currentMonitorWorkArea: vi.fn(),
  settingsGet: vi.fn(),
  settingsSet: vi.fn(),
  enterPeek: vi.fn(),
  onPeekExpanded: vi.fn(),
  windowIsMinimized: vi.fn(),
}));

const getWindowMock = vi.mocked(getWindow);
const innerLogicalSizeMock = vi.mocked(innerLogicalSize);
const setSizeLogicalMock = vi.mocked(setSizeLogical);
const setMinSizeLogicalMock = vi.mocked(setMinSizeLogical);
const isAlwaysOnTopWindowMock = vi.mocked(isAlwaysOnTopWindow);
const outerPositionMock = vi.mocked(windowOuterPosition);
const outerSizeMock = vi.mocked(windowOuterSize);
const workAreaMock = vi.mocked(currentMonitorWorkArea);
const enterPeekMock = vi.mocked(enterPeek);
const onPeekExpandedMock = vi.mocked(onPeekExpanded);
const minimizedMock = vi.mocked(windowIsMinimized);

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

async function flush(times = 40): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 捕获 onPeekExpanded 注册的回调并返回触发器。 */
function capturePeekExpanded(unlisten = vi.fn()) {
  let listener: (() => void) | null = null;
  onPeekExpandedMock.mockImplementation((cb: () => void) => {
    listener = cb;
    return Promise.resolve(unlisten);
  });
  return {
    unlisten,
    fire: async (): Promise<void> => {
      if (!listener) throw new Error('未注册 peek-expanded 回调');
      await act(async () => {
        listener?.();
        await Promise.resolve();
      });
      await flush();
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  document.body.classList.remove('is-collapsed', 'is-browser');
  getWindowMock.mockReturnValue({ setSize: vi.fn(), setMinSize: vi.fn() });
  innerLogicalSizeMock.mockResolvedValue({ width: 800, height: 600 });
  setSizeLogicalMock.mockResolvedValue(undefined);
  setMinSizeLogicalMock.mockResolvedValue(undefined);
  isAlwaysOnTopWindowMock.mockResolvedValue(true);
  vi.mocked(settingsGet).mockResolvedValue(null);
  vi.mocked(settingsSet).mockResolvedValue(undefined);
  enterPeekMock.mockResolvedValue(undefined);
  minimizedMock.mockResolvedValue(false);
  outerSizeMock.mockResolvedValue({ width: 980, height: 1520 });
  onPeekExpandedMock.mockResolvedValue(() => {});
  slideWindowYMock.mockResolvedValue('completed');
  outerPositionMock.mockResolvedValue({ x: 0, y: 0 });
  workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.body.classList.remove('is-collapsed', 'is-browser');
});

describe('useWindowChrome 收起动画（上滑后 enterPeek）', () => {
  it('工作区顶部 y=40、x=12 时 slideWindowY(40, 40−H, 160, {x:12}) 先于 enterPeek', async () => {
    outerPositionMock.mockResolvedValue({ x: 12, y: 40 });
    workAreaMock.mockResolvedValue({ x: 0, y: 40, width: 1920, height: 1040 });
    outerSizeMock.mockResolvedValue({ width: 980, height: 1520 });
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(slideWindowYMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock).toHaveBeenCalledWith(40, -1480, 160, { x: 12 });
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock.mock.invocationCallOrder[0]).toBeLessThan(
      enterPeekMock.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('动画期间 animatingRef 阻断重入：连续移出只走一次流程，结束后可再次触发', async () => {
    const gate = deferred<'completed'>();
    slideWindowYMock.mockReturnValueOnce(gate.promise);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);
    expect(enterPeekMock).not.toHaveBeenCalled();
    expect(outerPositionMock).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);
    expect(outerPositionMock).toHaveBeenCalledTimes(1);
    expect(enterPeekMock).not.toHaveBeenCalled();

    await act(async () => {
      gate.resolve('completed');
      await gate.promise;
    });
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenCalledTimes(2);
    expect(enterPeekMock).toHaveBeenCalledTimes(2);
  });

  it('enterPeek 失败：console.warn 并把窗口滑回工作区顶部，之后可重试', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    outerPositionMock
      .mockResolvedValueOnce({ x: 0, y: 0 })
      .mockResolvedValueOnce({ x: 0, y: -1520 });
    enterPeekMock.mockRejectedValueOnce(new Error('进入指示条失败'));
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(warnSpy).toHaveBeenCalled();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock.mock.calls.map((call) => call.slice(0, 3))).toEqual([
      [0, -1520, 160],
      [-1520, 0, 160],
    ]);

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenCalledTimes(3);
    expect(enterPeekMock).toHaveBeenCalledTimes(2);
  });

  it('enterPeek 失败且读不到当前位置时以 top−H 为起点滑回；outerSize 读取失败则跳过滑动直接 enterPeek', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    outerPositionMock
      .mockResolvedValueOnce({ x: 3, y: 0 })
      .mockResolvedValueOnce(null);
    enterPeekMock.mockRejectedValueOnce(new Error('失败'));
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenLastCalledWith(-1520, 0, 160, { x: 3 });
    expect(warnSpy).toHaveBeenCalled();

    cleanup();
    slideWindowYMock.mockClear();
    outerSizeMock.mockResolvedValue(null);
    outerPositionMock.mockResolvedValue({ x: 0, y: 0 });
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).not.toHaveBeenCalled();
    expect(enterPeekMock).toHaveBeenCalledTimes(2);
  });
});

describe('useWindowChrome 展开动画（peek-expanded 下滑回顶）', () => {
  it('挂载时注册 onPeekExpanded；收到事件后 slideWindowY(curY, top, 180, {x})', async () => {
    const captured = capturePeekExpanded();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(onPeekExpandedMock).toHaveBeenCalledTimes(1);

    outerPositionMock.mockResolvedValueOnce({ x: 12, y: -1520 });
    workAreaMock.mockResolvedValueOnce({ x: 0, y: 0, width: 1920, height: 1040 });
    await captured.fire();

    expect(slideWindowYMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock).toHaveBeenCalledWith(-1520, 0, 180, { x: 12 });
  });

  it('展开时 curY 与 top−H 不一致也按 to=top 滑回；位置读取失败或已在顶部不滑动', async () => {
    const captured = capturePeekExpanded();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    outerPositionMock.mockResolvedValueOnce({ x: 5, y: -900 });
    workAreaMock.mockResolvedValueOnce({ x: 0, y: 0, width: 1920, height: 1040 });
    await captured.fire();
    expect(slideWindowYMock).toHaveBeenLastCalledWith(-900, 0, 180, { x: 5 });

    outerPositionMock.mockResolvedValueOnce({ x: 5, y: 0 });
    workAreaMock.mockResolvedValueOnce({ x: 0, y: 0, width: 1920, height: 1040 });
    await captured.fire();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);

    outerPositionMock.mockResolvedValueOnce(null);
    await captured.fire();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);

    // 失败路径未锁死：后续事件仍可滑动
    outerPositionMock.mockResolvedValueOnce({ x: 5, y: -1520 });
    workAreaMock.mockResolvedValueOnce({ x: 0, y: 0, width: 1920, height: 1040 });
    await captured.fire();
    expect(slideWindowYMock).toHaveBeenCalledTimes(2);
  });

  it('展开下滑动画期间 mouseleave 不触发收起（animatingRef 阻断）', async () => {
    const captured = capturePeekExpanded();
    const gate = deferred<'completed'>();
    slideWindowYMock.mockReturnValueOnce(gate.promise);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    outerPositionMock.mockResolvedValueOnce({ x: 0, y: -1520 });
    workAreaMock.mockResolvedValueOnce({ x: 0, y: 0, width: 1920, height: 1040 });
    await captured.fire();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
    expect(slideWindowYMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve('completed');
      await gate.promise;
    });
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(slideWindowYMock).toHaveBeenCalledTimes(2);
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('卸载时调用 unlisten；注册尚未完成就卸载也会在完成时立即取消订阅', async () => {
    const unlisten = vi.fn();
    onPeekExpandedMock.mockResolvedValueOnce(unlisten);
    const { unmount } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);

    const gate = deferred<() => void>();
    onPeekExpandedMock.mockReturnValueOnce(gate.promise);
    const late = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    late.unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);
    await act(async () => {
      gate.resolve(unlisten);
      await gate.promise;
    });
    expect(unlisten).toHaveBeenCalledTimes(2);
  });

  it('onPeekExpanded 注册失败不崩溃；卸载后迟到的事件回调不再滑动', async () => {
    const captured = capturePeekExpanded();
    const { unmount } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    unmount();
    await captured.fire();
    expect(slideWindowYMock).not.toHaveBeenCalled();

    onPeekExpandedMock.mockRejectedValueOnce(new Error('监听失败'));
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
  });
});
