import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeWindow,
  currentMonitorWorkArea,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  minimizeWindow,
  onPeekExpanded,
  setAlwaysOnTopWindow,
  setMinSizeLogical,
  setSizeLogical,
  windowIsMinimized,
  windowOuterPosition,
  windowOuterSize,
  windowSetPosition,
} from './window';

const windowModule = vi.hoisted(() => ({
  getCurrentWindow: vi.fn(),
  currentMonitor: vi.fn(),
  listen: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({ listen: windowModule.listen }));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: windowModule.getCurrentWindow,
  currentMonitor: windowModule.currentMonitor,
  LogicalSize: class MockLogicalSize {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
  },
}));

function makeWin() {
  return {
    innerSize: vi.fn().mockResolvedValue({ width: 1024, height: 768 }),
    scaleFactor: vi.fn().mockResolvedValue(2),
    setSize: vi.fn().mockResolvedValue(undefined),
    setMinSize: vi.fn().mockResolvedValue(undefined),
    minimize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    isAlwaysOnTop: vi.fn().mockResolvedValue(true),
    setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
    outerPosition: vi.fn().mockResolvedValue({ x: 0, y: 0 }),
    outerSize: vi.fn().mockResolvedValue({ width: 980, height: 1520 }),
    setPosition: vi.fn().mockResolvedValue(undefined),
    isMinimized: vi.fn().mockResolvedValue(false),
  };
}

beforeEach(() => {
  windowModule.getCurrentWindow.mockReset();
  windowModule.currentMonitor.mockReset();
  windowModule.listen.mockReset();
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('api/window 无窗口环境', () => {
  it('getWindow / innerLogicalSize 返回 null，其余方法拒绝可读错误', async () => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    expect(getWindow()).toBeNull();
    await expect(innerLogicalSize()).resolves.toBeNull();
    await expect(setSizeLogical(420, 44)).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(setMinSizeLogical(420, 560)).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(minimizeWindow()).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(closeWindow()).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(isAlwaysOnTopWindow()).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(setAlwaysOnTopWindow(true)).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(windowOuterPosition()).resolves.toBeNull();
    await expect(windowOuterSize()).resolves.toBeNull();
    await expect(windowIsMinimized()).resolves.toBeNull();
    await expect(currentMonitorWorkArea()).resolves.toBeNull();
    await expect(windowSetPosition(0, -760)).rejects.toThrow('需在 Tauri 应用中运行');
    const unlisten = await onPeekExpanded(() => {});
    expect(typeof unlisten).toBe('function');
    expect(() => unlisten()).not.toThrow();
    expect(windowModule.listen).not.toHaveBeenCalled();
    expect(windowModule.getCurrentWindow).not.toHaveBeenCalled();
    expect(windowModule.currentMonitor).not.toHaveBeenCalled();
  });

  it('getCurrentWindow 抛错时 getWindow 返回 null', () => {
    windowModule.getCurrentWindow.mockImplementationOnce(() => {
      throw new Error('no window');
    });
    expect(getWindow()).toBeNull();
  });
});

describe('api/window 窗口方法封装', () => {
  it('getWindow 返回当前窗口，innerLogicalSize 按 scaleFactor 四舍五入', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    expect(getWindow()).toBe(win);

    win.innerSize.mockResolvedValueOnce({ width: 1024, height: 768 });
    await expect(innerLogicalSize()).resolves.toEqual({ width: 512, height: 384 });

    win.scaleFactor.mockResolvedValueOnce(1.5);
    win.innerSize.mockResolvedValueOnce({ width: 1000, height: 700 });
    await expect(innerLogicalSize()).resolves.toEqual({ width: 667, height: 467 });
  });

  it('innerLogicalSize 失败 / 尺寸非法返回 null', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    win.innerSize.mockResolvedValueOnce({ width: 0, height: 500 });
    await expect(innerLogicalSize()).resolves.toBeNull();
    win.innerSize.mockRejectedValueOnce(new Error('读取失败'));
    await expect(innerLogicalSize()).resolves.toBeNull();
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(innerLogicalSize()).resolves.toBeNull();
  });

  it('setSizeLogical / setMinSizeLogical 传 LogicalSize 并透传可读错误', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    await setSizeLogical(460, 44);
    expect(win.setSize).toHaveBeenCalledTimes(1);
    expect(win.setSize).toHaveBeenCalledWith(expect.objectContaining({ width: 460, height: 44 }));
    await setMinSizeLogical(420, 560);
    expect(win.setMinSize).toHaveBeenCalledWith(expect.objectContaining({ width: 420, height: 560 }));

    win.setSize.mockRejectedValueOnce('尺寸被拒绝');
    await expect(setSizeLogical(1, 2)).rejects.toThrow('尺寸被拒绝');

    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(setSizeLogical(1, 2)).rejects.toThrow('当前环境不支持调整窗口大小');
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(setMinSizeLogical(1, 2)).rejects.toThrow('当前环境不支持调整窗口大小');
  });

  it('minimizeWindow / closeWindow / isAlwaysOnTopWindow / setAlwaysOnTopWindow', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);

    await minimizeWindow();
    expect(win.minimize).toHaveBeenCalledTimes(1);
    await closeWindow();
    expect(win.close).toHaveBeenCalledTimes(1);

    await expect(isAlwaysOnTopWindow()).resolves.toBe(true);
    win.isAlwaysOnTop.mockResolvedValueOnce(false);
    await expect(isAlwaysOnTopWindow()).resolves.toBe(false);
    win.isAlwaysOnTop.mockRejectedValueOnce(new Error('读取置顶失败'));
    await expect(isAlwaysOnTopWindow()).rejects.toThrow('读取置顶失败');

    await setAlwaysOnTopWindow(false);
    expect(win.setAlwaysOnTop).toHaveBeenCalledWith(false);
    win.setAlwaysOnTop.mockRejectedValueOnce('置顶失败');
    await expect(setAlwaysOnTopWindow(true)).rejects.toThrow('置顶失败');

    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(minimizeWindow()).rejects.toThrow('当前环境不支持该窗口操作');
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(closeWindow()).rejects.toThrow('当前环境不支持该窗口操作');
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(isAlwaysOnTopWindow()).rejects.toThrow('当前环境不支持该窗口操作');
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(setAlwaysOnTopWindow(true)).rejects.toThrow('当前环境不支持该窗口操作');
  });

  it('windowOuterPosition 返回外框坐标；无窗口/失败返回 null', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    win.outerPosition.mockResolvedValueOnce({ x: 12, y: 34 });
    await expect(windowOuterPosition()).resolves.toEqual({ x: 12, y: 34 });

    win.outerPosition.mockRejectedValueOnce(new Error('读取失败'));
    await expect(windowOuterPosition()).resolves.toBeNull();

    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(windowOuterPosition()).resolves.toBeNull();
  });

  it('windowOuterSize 返回外框尺寸；失败/非法/不支持返回 null', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    await expect(windowOuterSize()).resolves.toEqual({ width: 980, height: 1520 });

    win.outerSize.mockResolvedValueOnce({ width: 0, height: 100 });
    await expect(windowOuterSize()).resolves.toBeNull();
    win.outerSize.mockResolvedValueOnce({ width: Number.NaN, height: 100 });
    await expect(windowOuterSize()).resolves.toBeNull();
    win.outerSize.mockRejectedValueOnce(new Error('读取尺寸失败'));
    await expect(windowOuterSize()).resolves.toBeNull();
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(windowOuterSize()).resolves.toBeNull();
  });

  it('windowSetPosition 以取整物理坐标调用 setPosition，并透传可读错误', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);
    await windowSetPosition(12.4, -759.6);
    expect(win.setPosition).toHaveBeenCalledTimes(1);
    const arg = win.setPosition.mock.calls[0]?.[0] as { x: number; y: number; type?: string };
    expect(arg).toMatchObject({ x: 12, y: -760 });
    expect(arg?.type).toBe('Physical');

    await expect(windowSetPosition(Number.NaN, 0)).rejects.toThrow('窗口坐标无效');
    win.setPosition.mockRejectedValueOnce('移动被拒绝');
    await expect(windowSetPosition(0, 0)).rejects.toThrow('移动被拒绝');
    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(windowSetPosition(0, 0)).rejects.toThrow('当前环境不支持移动窗口');
  });

  it('onPeekExpanded 注册 peek-expanded 监听并返回可用的 unlisten', async () => {
    const unlistenInner = vi.fn();
    windowModule.listen.mockResolvedValueOnce(unlistenInner);
    const cb = vi.fn();
    const unlisten = await onPeekExpanded(cb);
    expect(windowModule.listen).toHaveBeenCalledTimes(1);
    const [eventName, handler] = windowModule.listen.mock.calls[0] as [string, () => void];
    expect(eventName).toBe('peek-expanded');
    handler();
    expect(cb).toHaveBeenCalledTimes(1);
    unlisten();
    expect(unlistenInner).toHaveBeenCalledTimes(1);

    windowModule.listen.mockRejectedValueOnce(new Error('监听失败'));
    const noop = await onPeekExpanded(cb);
    expect(typeof noop).toBe('function');
    expect(() => noop()).not.toThrow();

    const throwingUnlisten = vi.fn(() => {
      throw new Error('取消失败');
    });
    windowModule.listen.mockResolvedValueOnce(throwingUnlisten);
    const safe = await onPeekExpanded(cb);
    expect(() => safe()).not.toThrow();
  });

  it('windowIsMinimized 返回最小化状态；失败/不支持/缺失返回 null', async () => {
    const win = makeWin();
    windowModule.getCurrentWindow.mockReturnValue(win);

    await expect(windowIsMinimized()).resolves.toBe(false);
    win.isMinimized.mockResolvedValueOnce(true);
    await expect(windowIsMinimized()).resolves.toBe(true);
    win.isMinimized.mockRejectedValueOnce(new Error('读取最小化失败'));
    await expect(windowIsMinimized()).resolves.toBeNull();
    win.isMinimized.mockResolvedValueOnce(undefined as never);
    await expect(windowIsMinimized()).resolves.toBeNull();

    windowModule.getCurrentWindow.mockReturnValueOnce({});
    await expect(windowIsMinimized()).resolves.toBeNull();
  });

  it('currentMonitorWorkArea 返回工作区；无显示器/失败返回 null', async () => {
    windowModule.currentMonitor.mockResolvedValueOnce({
      workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
    });
    await expect(currentMonitorWorkArea()).resolves.toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1040,
    });

    windowModule.currentMonitor.mockResolvedValueOnce(null);
    await expect(currentMonitorWorkArea()).resolves.toBeNull();

    windowModule.currentMonitor.mockRejectedValueOnce(new Error('显示器读取失败'));
    await expect(currentMonitorWorkArea()).resolves.toBeNull();
  });
});
