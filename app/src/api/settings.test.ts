import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { settingsGet, settingsSet } from './settings';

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

describe('settings api', () => {
  it('settingsGet 传 { key } 并原样返回字符串；null / 非字符串归一为 null', async () => {
    invokeMock.mockResolvedValueOnce('false');
    await expect(settingsGet('autoCollapseEnabled')).resolves.toBe('false');
    expect(invokeMock).toHaveBeenLastCalledWith('settings_get', { key: 'autoCollapseEnabled' });

    invokeMock.mockResolvedValueOnce(null);
    await expect(settingsGet('missing')).resolves.toBeNull();
    expect(invokeMock).toHaveBeenLastCalledWith('settings_get', { key: 'missing' });

    const badValue: string | null = JSON.parse('123');
    invokeMock.mockResolvedValueOnce(badValue);
    await expect(settingsGet('bad')).resolves.toBeNull();
  });

  it('settingsSet 传 { key, value }', async () => {
    invokeMock.mockResolvedValueOnce(null);
    await settingsSet('autoCollapseEnabled', 'true');
    expect(invokeMock).toHaveBeenLastCalledWith('settings_set', {
      key: 'autoCollapseEnabled',
      value: 'true',
    });
  });

  it('非 Tauri 环境：get/set 均拒绝可读错误且不调用底层 invoke', async () => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    await expect(settingsGet('autoCollapseEnabled')).rejects.toThrow('需在 Tauri 应用中运行');
    await expect(settingsSet('autoCollapseEnabled', 'false')).rejects.toThrow(
      '需在 Tauri 应用中运行',
    );
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('后端拒绝时透传归一化错误消息', async () => {
    invokeMock.mockRejectedValueOnce('数据库被锁定');
    await expect(settingsGet('k')).rejects.toThrow('数据库被锁定');
    invokeMock.mockRejectedValueOnce(new Error('磁盘已满'));
    await expect(settingsSet('k', 'v')).rejects.toThrow('磁盘已满');
  });
});
