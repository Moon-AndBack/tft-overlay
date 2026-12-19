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

function mockSnapped(y = 0): void {
  outerPositionMock.mockResolvedValue({ x: 0, y });
  workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.body.classList.remove('is-collapsed', 'is-browser');
});

describe('useWindowChrome 贴顶自动收起：失灵恢复与忙碌', () => {
  it('窗口失焦后残留的输入框焦点不再阻止触发', async () => {
    mockSnapped();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    hasFocus.mockReturnValue(false);
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('窗口失焦（blur）时自动重新评估：贴顶且指针在窗外则触发', async () => {
    mockSnapped();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    hasFocus.mockReturnValue(false);
    fireEvent.blur(window);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('窗口最小化失焦（blur）不触发 enterPeek', async () => {
    mockSnapped();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
    hasFocus.mockReturnValue(false);
    minimizedMock.mockResolvedValue(true);
    fireEvent.blur(window);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('异步贴顶查询期间窗口被最小化：不触发 enterPeek', async () => {
    const gate = deferred<{ x: number; y: number } | null>();
    outerPositionMock.mockReturnValueOnce(gate.promise);
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    minimizedMock.mockResolvedValue(true);
    await act(async () => {
      gate.resolve({ x: 0, y: 0 });
      await gate.promise;
    });
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('贴顶查询异常按未贴顶处理，下次移出可重试', async () => {
    outerPositionMock.mockRejectedValueOnce(new Error('查询失败'));
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    mockSnapped();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('enterPeek 失败仅 console.warn，不抛错、不改折叠状态，之后可重试', async () => {
    mockSnapped();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    enterPeekMock.mockRejectedValueOnce(new Error('进入指示条失败'));
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
    expect(result.current.collapsed).toBe(false);
    expect(document.body).not.toHaveClass('is-collapsed');

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(2);
  });

  it('enterPeek 忙碌期间防重入：连续移出只调用一次，结束后可再次触发', async () => {
    mockSnapped();
    const gate = deferred<void>();
    enterPeekMock.mockReturnValueOnce(gate.promise);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(2);
  });

  it('异步贴顶查询期间指针移回窗内：不触发 enterPeek', async () => {
    const gate = deferred<{ x: number; y: number } | null>();
    outerPositionMock.mockReturnValueOnce(gate.promise);
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    fireEvent.mouseEnter(document.documentElement);
    await act(async () => {
      gate.resolve({ x: 0, y: 0 });
      await gate.promise;
    });
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('异步贴顶查询期间关闭开关：不触发 enterPeek', async () => {
    const gate = deferred<{ x: number; y: number } | null>();
    outerPositionMock.mockReturnValueOnce(gate.promise);
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    act(() => result.current.setAutoCollapseEnabled(false));
    await act(async () => {
      gate.resolve({ x: 0, y: 0 });
      await gate.promise;
    });
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('异步贴顶查询期间卸载：不触发 enterPeek', async () => {
    const gate = deferred<{ x: number; y: number } | null>();
    outerPositionMock.mockReturnValueOnce(gate.promise);
    workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
    const { unmount } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    unmount();
    await act(async () => {
      gate.resolve({ x: 0, y: 0 });
      await gate.promise;
    });
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });
});
