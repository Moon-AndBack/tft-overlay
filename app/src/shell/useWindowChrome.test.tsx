import { act, cleanup, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeWindow,
  enterPeek,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  onPeekExpanded,
  setAlwaysOnTopWindow,
  setMinSizeLogical,
  setSizeLogical,
  settingsGet,
  settingsSet,
  windowOuterSize,
} from '../api';
import { ToastProvider } from '../state/toast/ToastProvider';
import {
  AUTO_COLLAPSE_SETTING_KEY,
  COLLAPSE_TITLE_HEIGHT,
  DEFAULT_SIZE,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  useWindowChrome,
} from './useWindowChrome';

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
  windowIsMinimized: vi.fn(),
  currentMonitorWorkArea: vi.fn(),
  settingsGet: vi.fn(),
  settingsSet: vi.fn(),
  enterPeek: vi.fn(),
  onPeekExpanded: vi.fn(),
}));

const getWindowMock = vi.mocked(getWindow);
const innerLogicalSizeMock = vi.mocked(innerLogicalSize);
const setSizeLogicalMock = vi.mocked(setSizeLogical);
const setMinSizeLogicalMock = vi.mocked(setMinSizeLogical);
const closeWindowMock = vi.mocked(closeWindow);
const isAlwaysOnTopWindowMock = vi.mocked(isAlwaysOnTopWindow);
const setAlwaysOnTopWindowMock = vi.mocked(setAlwaysOnTopWindow);
const settingsGetMock = vi.mocked(settingsGet);
const settingsSetMock = vi.mocked(settingsSet);

function makeWin() {
  return { setSize: vi.fn(), setMinSize: vi.fn() };
}

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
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

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  document.body.classList.remove('is-collapsed', 'is-browser');
  getWindowMock.mockReturnValue(makeWin());
  innerLogicalSizeMock.mockResolvedValue({ width: 800, height: 600 });
  setSizeLogicalMock.mockResolvedValue(undefined);
  setMinSizeLogicalMock.mockResolvedValue(undefined);
  closeWindowMock.mockResolvedValue(undefined);
  isAlwaysOnTopWindowMock.mockResolvedValue(true);
  setAlwaysOnTopWindowMock.mockResolvedValue(undefined);
  settingsGetMock.mockResolvedValue(null);
  settingsSetMock.mockResolvedValue(undefined);
  vi.mocked(enterPeek).mockResolvedValue(undefined);
  vi.mocked(onPeekExpanded).mockResolvedValue(() => {});
  vi.mocked(windowOuterSize).mockResolvedValue({ width: 980, height: 1520 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.classList.remove('is-collapsed', 'is-browser');
});

describe('useWindowChrome', () => {
  it('导出窗口尺寸常量', () => {
    expect(WINDOW_MIN_WIDTH).toBe(490);
    expect(WINDOW_MIN_HEIGHT).toBe(560);
    expect(COLLAPSE_TITLE_HEIGHT).toBe(44);
    expect(DEFAULT_SIZE).toEqual({ width: 490, height: 760 });
  });

  it('挂载时校准置顶状态；失败沿用本地默认 true 且不弹 toast', async () => {
    isAlwaysOnTopWindowMock.mockResolvedValueOnce(false);
    const first = renderHook(() => useWindowChrome(), { wrapper });
    expect(first.result.current.pinned).toBe(true);
    await flush();
    expect(first.result.current.pinned).toBe(false);
    first.unmount();

    isAlwaysOnTopWindowMock.mockRejectedValueOnce(new Error('读取失败'));
    const second = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(second.result.current.pinned).toBe(true);
    expect(document.querySelectorAll('.toast')).toHaveLength(0);
  });

  it('togglePin：重读状态→取反→setAlwaysOnTopWindow；失败 toast；busy 防重入', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    isAlwaysOnTopWindowMock.mockResolvedValueOnce(true);
    await act(async () => {
      await result.current.togglePin();
    });
    expect(setAlwaysOnTopWindowMock).toHaveBeenLastCalledWith(false);
    expect(result.current.pinned).toBe(false);

    isAlwaysOnTopWindowMock.mockResolvedValueOnce(false);
    await act(async () => {
      await result.current.togglePin();
    });
    expect(setAlwaysOnTopWindowMock).toHaveBeenLastCalledWith(true);
    expect(result.current.pinned).toBe(true);

    isAlwaysOnTopWindowMock.mockRejectedValueOnce(new Error('读不到'));
    await act(async () => {
      await result.current.togglePin();
    });
    expect(setAlwaysOnTopWindowMock).toHaveBeenLastCalledWith(false);
    expect(result.current.pinned).toBe(false);

    setAlwaysOnTopWindowMock.mockRejectedValueOnce(new Error('置顶拒绝'));
    isAlwaysOnTopWindowMock.mockResolvedValueOnce(false);
    await act(async () => {
      await result.current.togglePin();
    });
    expect(screen.getByText('切换置顶失败：置顶拒绝')).toHaveClass('toast-error');
    expect(result.current.pinned).toBe(false);

    const gate = deferred();
    setAlwaysOnTopWindowMock.mockReturnValueOnce(gate.promise);
    isAlwaysOnTopWindowMock.mockResolvedValueOnce(false);
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.togglePin();
    });
    expect(result.current.pinBusy).toBe(true);
    await act(async () => {
      await result.current.togglePin();
    });
    expect(setAlwaysOnTopWindowMock).toHaveBeenCalledTimes(5);
    await act(async () => {
      gate.resolve();
      await running;
    });
    expect(result.current.pinBusy).toBe(false);
    expect(result.current.pinned).toBe(true);
  });

  it('无 Tauri 时置顶/收起/关闭均 toast「需在 Tauri 应用中运行」，不再暴露 minimize', async () => {
    getWindowMock.mockReturnValue(null);
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect('minimize' in result.current).toBe(false);

    now += 1000;
    await act(async () => {
      await result.current.togglePin();
    });
    now += 1000;
    await act(async () => {
      await result.current.toggleCollapse();
    });
    now += 1000;
    await act(async () => {
      await result.current.close();
    });
    expect(screen.getAllByText('需在 Tauri 应用中运行')).toHaveLength(3);
    for (const el of screen.getAllByText('需在 Tauri 应用中运行')) {
      expect(el).toHaveClass('toast-warn');
    }
    expect(await result.current.expandIfCollapsed()).toBe(true);
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
    expect(setMinSizeLogicalMock).not.toHaveBeenCalled();
    expect(closeWindowMock).not.toHaveBeenCalled();
  });

  it('toggleCollapse 收起/展开调用序列与 body.is-collapsed 同步', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(setMinSizeLogicalMock).toHaveBeenNthCalledWith(1, 490, 44);
    expect(setSizeLogicalMock).toHaveBeenNthCalledWith(1, 800, 44);
    expect(setMinSizeLogicalMock.mock.invocationCallOrder[0]).toBeLessThan(
      setSizeLogicalMock.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result.current.collapsed).toBe(true);
    expect(document.body).toHaveClass('is-collapsed');

    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(setSizeLogicalMock).toHaveBeenNthCalledWith(2, 800, 600);
    expect(setMinSizeLogicalMock).toHaveBeenNthCalledWith(2, 490, 560);
    expect(setSizeLogicalMock.mock.invocationCallOrder[1]).toBeLessThan(
      setMinSizeLogicalMock.mock.invocationCallOrder[1] ?? 0,
    );
    expect(result.current.collapsed).toBe(false);
    expect(document.body).not.toHaveClass('is-collapsed');
  });

  it('收起前 innerLogicalSize 失败：回退 window.innerWidth/innerHeight，0 时回退默认 490×760', async () => {
    innerLogicalSizeMock.mockResolvedValueOnce(null);
    const first = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    await act(async () => {
      await first.result.current.toggleCollapse();
    });
    expect(setSizeLogicalMock).toHaveBeenLastCalledWith(window.innerWidth, 44);
    first.unmount();

    const originalW = window.innerWidth;
    const originalH = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 0 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 0 });
    try {
      setSizeLogicalMock.mockClear();
      innerLogicalSizeMock.mockResolvedValueOnce(null);
      const second = renderHook(() => useWindowChrome(), { wrapper });
      await flush();
      await act(async () => {
        await second.result.current.toggleCollapse();
      });
      expect(setSizeLogicalMock).toHaveBeenCalledWith(490, 44);
      await act(async () => {
        await second.result.current.expandIfCollapsed();
      });
      expect(setSizeLogicalMock).toHaveBeenLastCalledWith(490, 760);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalW });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalH });
    }
  });

  it('收起时 setSize 失败：回滚 setMinSize(490,560) 并 toast「收起窗口失败：…」', async () => {
    setSizeLogicalMock.mockRejectedValueOnce(new Error('缩小失败'));
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(setSizeLogicalMock).toHaveBeenCalledWith(800, 44);
    expect(setMinSizeLogicalMock).toHaveBeenNthCalledWith(1, 490, 44);
    expect(setMinSizeLogicalMock).toHaveBeenNthCalledWith(2, 490, 560);
    expect(screen.getByText('收起窗口失败：缩小失败')).toHaveClass('toast-error');
    expect(result.current.collapsed).toBe(false);
    expect(document.body).not.toHaveClass('is-collapsed');
  });

  it('展开失败 toast「展开窗口失败：…」且保持折叠；恢复最小尺寸失败仅 warn', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    await act(async () => {
      await result.current.toggleCollapse();
    });
    setSizeLogicalMock.mockRejectedValueOnce(new Error('放大失败'));
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(screen.getByText('展开窗口失败：放大失败')).toHaveClass('toast-error');
    expect(result.current.collapsed).toBe(true);
    expect(document.body).toHaveClass('is-collapsed');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setMinSizeLogicalMock.mockRejectedValueOnce(new Error('最小尺寸失败'));
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(result.current.collapsed).toBe(false);
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('缺 resize 方法：toast「当前环境不支持调整窗口大小」；expandIfCollapsed 返回 false', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    getWindowMock.mockReturnValue({});
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(screen.getByText('当前环境不支持调整窗口大小')).toHaveClass('toast-warn');
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
    expect(result.current.collapsed).toBe(false);

    getWindowMock.mockReturnValue(makeWin());
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(result.current.collapsed).toBe(true);
    getWindowMock.mockReturnValue({});
    const ok = await act(async () => result.current.expandIfCollapsed());
    expect(ok).toBe(false);
    expect(result.current.collapsed).toBe(true);
  });

  it('expandIfCollapsed：未折叠直接返回 true；折叠后成功展开返回 true，失败返回 false', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(await result.current.expandIfCollapsed()).toBe(true);
    expect(setSizeLogicalMock).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.toggleCollapse();
    });
    setSizeLogicalMock.mockRejectedValueOnce('展开炸了');
    let ok = true;
    await act(async () => {
      ok = await result.current.expandIfCollapsed();
    });
    expect(ok).toBe(false);
    expect(screen.getByText('展开窗口失败：展开炸了')).toHaveClass('toast-error');

    let ok2 = false;
    await act(async () => {
      ok2 = await result.current.expandIfCollapsed();
    });
    expect(ok2).toBe(true);
    expect(result.current.collapsed).toBe(false);
  });

  it('折叠/展开 busy 防重入', async () => {
    const gate = deferred();
    setSizeLogicalMock.mockReturnValueOnce(gate.promise);
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = result.current.toggleCollapse();
    });
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(setSizeLogicalMock).toHaveBeenCalledTimes(1);
    expect(setMinSizeLogicalMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      gate.resolve();
      await running;
    });
    expect(result.current.collapsed).toBe(true);
  });

  it('close 成功调用与失败 toast；不再暴露 minimize；卸载移除 body 类', async () => {
    const { result, unmount } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect('minimize' in result.current).toBe(false);
    await act(async () => {
      await result.current.close();
    });
    expect(closeWindowMock).toHaveBeenCalledTimes(1);

    closeWindowMock.mockRejectedValueOnce('关闭拒绝');
    await act(async () => {
      await result.current.close();
    });
    expect(screen.getByText('关闭窗口失败：关闭拒绝')).toHaveClass('toast-error');

    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(document.body).toHaveClass('is-collapsed');
    unmount();
    await flush();
    expect(document.body).not.toHaveClass('is-collapsed');
  });
});

describe('useWindowChrome 设置持久化', () => {
  it('挂载时读取 autoCollapseEnabled：false 生效；缺失/未知值保持默认 true', async () => {
    settingsGetMock.mockResolvedValueOnce('false');
    const first = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(settingsGetMock).toHaveBeenCalledWith(AUTO_COLLAPSE_SETTING_KEY);
    expect(first.result.current.autoCollapseEnabled).toBe(false);
    first.unmount();

    settingsGetMock.mockResolvedValueOnce(null);
    const second = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(second.result.current.autoCollapseEnabled).toBe(true);
    second.unmount();

    settingsGetMock.mockResolvedValueOnce('maybe');
    const third = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(third.result.current.autoCollapseEnabled).toBe(true);
  });

  it('读取失败（含非 Tauri 环境）回退默认 true 且不弹 toast', async () => {
    settingsGetMock.mockRejectedValueOnce(new Error('需在 Tauri 应用中运行'));
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    expect(result.current.autoCollapseEnabled).toBe(true);
    expect(document.querySelectorAll('.toast')).toHaveLength(0);
  });

  it('切换开关写入 SQLite（"true"/"false"）；写入失败仅 warn 并保留内存状态', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    act(() => result.current.setAutoCollapseEnabled(false));
    expect(settingsSetMock).toHaveBeenLastCalledWith(AUTO_COLLAPSE_SETTING_KEY, 'false');
    act(() => result.current.toggleAutoCollapse());
    expect(settingsSetMock).toHaveBeenLastCalledWith(AUTO_COLLAPSE_SETTING_KEY, 'true');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    settingsSetMock.mockRejectedValueOnce(new Error('磁盘已满'));
    act(() => result.current.setAutoCollapseEnabled(false));
    expect(result.current.autoCollapseEnabled).toBe(false);
    await flush();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('读取完成前用户已切换：以用户操作为准，不被迟到结果覆盖', async () => {
    const gate = deferred<string | null>();
    settingsGetMock.mockReturnValueOnce(gate.promise);
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    act(() => result.current.setAutoCollapseEnabled(false));
    await act(async () => {
      gate.resolve('true');
      await gate.promise;
    });
    await flush();
    expect(result.current.autoCollapseEnabled).toBe(false);
  });
});
