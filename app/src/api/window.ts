/**
 * 窗口控制封装（@tauri-apps/api/window）。
 * - getWindow()：非 Tauri 环境或获取失败返回 null
 * - innerLogicalSize()：物理像素 ÷ 缩放因子（四舍五入）；失败返回 null
 * - 其余写操作/查询：无窗口时抛出可读 Error('需在 Tauri 应用中运行')；
 *   底层失败统一包装为可读消息的 Error（保留 cause），由调用方 toast。
 */
import { PhysicalPosition } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { currentMonitor, getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import type { Window as TauriWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from './client';
import { normalizeErrorMessage } from './errors';

export interface LogicalWindowSize {
  width: number;
  height: number;
}

/** 窗口对象的最小结构类型（测试可注入只含所需方法的对象）。 */
export type AppWindowLike = Partial<
  Pick<
    TauriWindow,
    | 'setSize'
    | 'setMinSize'
    | 'setPosition'
    | 'minimize'
    | 'close'
    | 'isAlwaysOnTop'
    | 'setAlwaysOnTop'
    | 'innerSize'
    | 'outerSize'
    | 'scaleFactor'
    | 'outerPosition'
    | 'isMinimized'
  >
>;

function readableError(err: unknown): Error {
  return new Error(normalizeErrorMessage(err), { cause: err });
}

function requireWindow(): AppWindowLike {
  const win = getWindow();
  if (!win) throw new Error('需在 Tauri 应用中运行');
  return win;
}

/** 当前 Tauri 窗口对象；浏览器环境或获取失败返回 null。 */
export function getWindow(): AppWindowLike | null {
  if (!isTauriRuntime()) return null;
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

/** 当前窗口内部逻辑尺寸（物理像素 ÷ scaleFactor，四舍五入）；无窗口或失败返回 null。 */
export async function innerLogicalSize(): Promise<LogicalWindowSize | null> {
  const win = getWindow();
  if (!win) return null;
  const innerSize = win.innerSize;
  if (typeof innerSize !== 'function') return null;
  try {
    let factor = 1;
    const scaleFactor = win.scaleFactor;
    if (typeof scaleFactor === 'function') {
      const value = await scaleFactor.call(win);
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) factor = value;
    }
    const size = await innerSize.call(win);
    if (!size || !(size.width > 0) || !(size.height > 0)) return null;
    const width = Math.round(size.width / factor);
    const height = Math.round(size.height / factor);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

/** 设置窗口逻辑尺寸。 */
export async function setSizeLogical(width: number, height: number): Promise<void> {
  const win = requireWindow();
  const setSize = win.setSize;
  if (typeof setSize !== 'function') throw new Error('当前环境不支持调整窗口大小');
  try {
    await setSize.call(win, new LogicalSize(width, height));
  } catch (err) {
    throw readableError(err);
  }
}

/** 设置窗口最小逻辑尺寸。 */
export async function setMinSizeLogical(width: number, height: number): Promise<void> {
  const win = requireWindow();
  const setMinSize = win.setMinSize;
  if (typeof setMinSize !== 'function') throw new Error('当前环境不支持调整窗口大小');
  try {
    await setMinSize.call(win, new LogicalSize(width, height));
  } catch (err) {
    throw readableError(err);
  }
}

export interface PhysicalPoint {
  x: number;
  y: number;
}

export interface PhysicalRect extends PhysicalPoint {
  width: number;
  height: number;
}

/** 窗口外框左上角物理坐标；无窗口/失败返回 null。 */
export async function windowOuterPosition(): Promise<PhysicalPoint | null> {
  const win = getWindow();
  if (!win || typeof win.outerPosition !== 'function') return null;
  try {
    const pos = await win.outerPosition.call(win);
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
    return { x: pos.x, y: pos.y };
  } catch {
    return null;
  }
}

export interface PhysicalSize {
  width: number;
  height: number;
}

/** 窗口外框物理尺寸；无窗口/失败/非法返回 null。 */
export async function windowOuterSize(): Promise<PhysicalSize | null> {
  const win = getWindow();
  if (!win || typeof win.outerSize !== 'function') return null;
  try {
    const size = await win.outerSize.call(win);
    if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height)) return null;
    if (!(size.width > 0) || !(size.height > 0)) return null;
    return { width: size.width, height: size.height };
  } catch {
    return null;
  }
}

/** 设置窗口外框左上角物理坐标（坐标取整为物理像素）。 */
export async function windowSetPosition(x: number, y: number): Promise<void> {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('窗口坐标无效');
  const win = requireWindow();
  const setPosition = win.setPosition;
  if (typeof setPosition !== 'function') throw new Error('当前环境不支持移动窗口');
  try {
    await setPosition.call(win, new PhysicalPosition(Math.round(x), Math.round(y)));
  } catch (err) {
    throw readableError(err);
  }
}

/**
 * 订阅「主窗口从指示条展开」事件（Rust expand_from_peek 向 main emit `peek-expanded`）。
 * 返回取消订阅函数；非 Tauri 环境或注册失败返回空函数（不抛错、不崩溃）。
 */
export async function onPeekExpanded(cb: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const unlisten = await listen('peek-expanded', () => cb());
    return () => {
      try {
        unlisten();
      } catch {
        /* 取消订阅失败忽略 */
      }
    };
  } catch {
    return () => {};
  }
}

/** 当前窗口是否处于最小化；无窗口/不支持/读取失败返回 null（调用方按非最小化处理）。 */
export async function windowIsMinimized(): Promise<boolean | null> {
  const win = getWindow();
  if (!win || typeof win.isMinimized !== 'function') return null;
  try {
    const value = await win.isMinimized.call(win);
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}

/** 窗口所在显示器的可用工作区（物理像素，不含任务栏）；无窗口/失败返回 null。 */
export async function currentMonitorWorkArea(): Promise<PhysicalRect | null> {
  if (!isTauriRuntime()) return null;
  try {
    const monitor = await currentMonitor();
    const area = monitor?.workArea;
    if (!area) return null;
    const { position, size } = area;
    if (!position || !size) return null;
    const rect = { x: position.x, y: position.y, width: size.width, height: size.height };
    return Object.values(rect).every((value) => Number.isFinite(value)) ? rect : null;
  } catch {
    return null;
  }
}

/** 最小化窗口。 */
export async function minimizeWindow(): Promise<void> {
  const win = requireWindow();
  const minimize = win.minimize;
  if (typeof minimize !== 'function') throw new Error('当前环境不支持该窗口操作');
  try {
    await minimize.call(win);
  } catch (err) {
    throw readableError(err);
  }
}

/** 关闭窗口。 */
export async function closeWindow(): Promise<void> {
  const win = requireWindow();
  const close = win.close;
  if (typeof close !== 'function') throw new Error('当前环境不支持该窗口操作');
  try {
    await close.call(win);
  } catch (err) {
    throw readableError(err);
  }
}

/** 读取窗口是否置顶；无窗口/失败抛可读 Error（由调用方沿用本地状态或提示）。 */
export async function isAlwaysOnTopWindow(): Promise<boolean> {
  const win = requireWindow();
  const isAlwaysOnTop = win.isAlwaysOnTop;
  if (typeof isAlwaysOnTop !== 'function') throw new Error('当前环境不支持该窗口操作');
  try {
    return (await isAlwaysOnTop.call(win)) === true;
  } catch (err) {
    throw readableError(err);
  }
}

/** 设置窗口置顶；无窗口/失败抛可读 Error（由调用方 toast）。 */
export async function setAlwaysOnTopWindow(on: boolean): Promise<void> {
  const win = requireWindow();
  const setAlwaysOnTop = win.setAlwaysOnTop;
  if (typeof setAlwaysOnTop !== 'function') throw new Error('当前环境不支持该窗口操作');
  try {
    await setAlwaysOnTop.call(win, on);
  } catch (err) {
    throw readableError(err);
  }
}
