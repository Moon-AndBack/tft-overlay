import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trayMenuHide, trayQuit, trayShowMain } from '../../api';
import { TrayMenu, isTrayMenuQuery } from '../TrayMenu';

vi.mock('../../api', () => ({
  trayShowMain: vi.fn(),
  trayQuit: vi.fn(),
  trayMenuHide: vi.fn(),
}));

const trayShowMainMock = vi.mocked(trayShowMain);
const trayQuitMock = vi.mocked(trayQuit);
const trayMenuHideMock = vi.mocked(trayMenuHide);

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
  trayShowMainMock.mockResolvedValue(undefined);
  trayQuitMock.mockResolvedValue(undefined);
  trayMenuHideMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('isTrayMenuQuery 入口分流判定', () => {
  it('search 含 tray-menu 参数即为托盘菜单窗口入口', () => {
    expect(isTrayMenuQuery('?tray-menu=1')).toBe(true);
    expect(isTrayMenuQuery('?tray-menu')).toBe(true);
    expect(isTrayMenuQuery('?foo=1&tray-menu=0')).toBe(true);
  });

  it('无 tray-menu 参数或空串不是托盘菜单入口', () => {
    expect(isTrayMenuQuery('')).toBe(false);
    expect(isTrayMenuQuery('?foo=1')).toBe(false);
    expect(isTrayMenuQuery('?tray-menus=1')).toBe(false);
  });
});

describe('TrayMenu', () => {
  it('渲染两行菜单项（显示主界面 / 退出），挂载时聚焦首项', () => {
    render(<TrayMenu />);

    expect(screen.getByRole('menu', { name: '托盘菜单' })).toBeInTheDocument();
    const show = screen.getByRole('menuitem', { name: '显示主界面' });
    const quit = screen.getByRole('menuitem', { name: '退出' });
    expect(show).toHaveClass('tray-menu-item');
    expect(quit).toHaveClass('tray-menu-item', 'tray-menu-item-danger');
    expect(show).toHaveFocus();
  });

  it('点击「显示主界面」调用 trayShowMain，点击「退出」调用 trayQuit', async () => {
    render(<TrayMenu />);

    fireEvent.click(screen.getByRole('menuitem', { name: '显示主界面' }));
    await flush();
    expect(trayShowMainMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('menuitem', { name: '退出' }));
    await flush();
    expect(trayQuitMock).toHaveBeenCalledTimes(1);
  });

  it('调用进行中防重入：重复点击不重复调用，结束后可再次触发', async () => {
    const gate = deferred<void>();
    trayShowMainMock.mockReturnValueOnce(gate.promise);
    render(<TrayMenu />);
    const show = screen.getByRole('menuitem', { name: '显示主界面' });

    fireEvent.click(show);
    fireEvent.click(show);
    expect(trayShowMainMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await flush();

    fireEvent.click(show);
    expect(trayShowMainMock).toHaveBeenCalledTimes(2);
  });

  it('动作失败仅 console.warn，不崩溃且释放 busy', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    trayShowMainMock.mockRejectedValueOnce(new Error('显示失败'));
    render(<TrayMenu />);
    const show = screen.getByRole('menuitem', { name: '显示主界面' });

    fireEvent.click(show);
    await flush();

    expect(warnSpy).toHaveBeenCalled();
    expect(warnSpy.mock.calls[0]?.[0]).toContain('显示主界面失败');

    fireEvent.click(screen.getByRole('menuitem', { name: '退出' }));
    await flush();
    expect(trayQuitMock).toHaveBeenCalledTimes(1);
  });

  it('Esc 隐藏菜单；失焦（点击外部）自动隐藏', async () => {
    render(<TrayMenu />);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await flush();
    expect(trayMenuHideMock).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    await flush();
    expect(trayMenuHideMock).toHaveBeenCalledTimes(2);
  });

  it('隐藏失败仅 console.warn，不崩溃', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    trayMenuHideMock.mockRejectedValueOnce(new Error('隐藏失败'));
    render(<TrayMenu />);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await flush();

    expect(warnSpy).toHaveBeenCalled();
    expect(warnSpy.mock.calls[0]?.[0]).toContain('隐藏托盘菜单失败');
  });

  it('Up/Down 在两行菜单项间循环移动焦点，其它键不移动', () => {
    render(<TrayMenu />);
    const menu = screen.getByRole('menu');
    const show = screen.getByRole('menuitem', { name: '显示主界面' });
    const quit = screen.getByRole('menuitem', { name: '退出' });
    expect(show).toHaveFocus();

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(quit).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(show).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(quit).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'a' });
    expect(quit).toHaveFocus();
  });
});
