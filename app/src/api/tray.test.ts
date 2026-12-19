import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { TftApiError } from './errors';
import { setTrayEnabled, trayMenuHide, trayQuit, trayShowMain } from './tray';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(tauriInvoke);

beforeEach(() => {
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(null);
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('api/tray', () => {
  it('trayShowMain / trayQuit / trayMenuHide 无参数调用对应命令', async () => {
    await trayShowMain();
    expect(invokeMock).toHaveBeenLastCalledWith('tray_show_main');
    await trayQuit();
    expect(invokeMock).toHaveBeenLastCalledWith('tray_quit');
    await trayMenuHide();
    expect(invokeMock).toHaveBeenLastCalledWith('tray_menu_hide');
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });

  it('setTrayEnabled 传 { enabled } 调用 tray_set_enabled', async () => {
    await setTrayEnabled(false);
    expect(invokeMock).toHaveBeenLastCalledWith('tray_set_enabled', { enabled: false });
    await setTrayEnabled(true);
    expect(invokeMock).toHaveBeenLastCalledWith('tray_set_enabled', { enabled: true });
    expect(invokeMock).toHaveBeenCalledTimes(2);
  });

  it('非 Tauri 环境抛 TftApiError(NO_TAURI)，不调用底层 invoke', async () => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    await expect(trayShowMain()).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'NO_TAURI',
      command: 'tray_show_main',
    });
    await expect(trayQuit()).rejects.toBeInstanceOf(TftApiError);
    await expect(trayMenuHide()).rejects.toBeInstanceOf(TftApiError);
    await expect(setTrayEnabled(true)).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'NO_TAURI',
      command: 'tray_set_enabled',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('底层调用失败包装为 TftApiError(INVOKE_FAILED) 并保留命令名与原始消息', async () => {
    invokeMock.mockRejectedValueOnce(new Error('主窗口显示失败'));
    await expect(trayShowMain()).rejects.toMatchObject({
      name: 'TftApiError',
      message: '主窗口显示失败',
      code: 'INVOKE_FAILED',
      command: 'tray_show_main',
    });

    invokeMock.mockRejectedValueOnce('退出失败');
    await expect(trayQuit()).rejects.toMatchObject({
      name: 'TftApiError',
      message: '退出失败',
      code: 'INVOKE_FAILED',
      command: 'tray_quit',
    });

    invokeMock.mockRejectedValueOnce('系统托盘图标不存在');
    await expect(setTrayEnabled(false)).rejects.toMatchObject({
      name: 'TftApiError',
      message: '系统托盘图标不存在',
      code: 'INVOKE_FAILED',
      command: 'tray_set_enabled',
    });
  });
});
