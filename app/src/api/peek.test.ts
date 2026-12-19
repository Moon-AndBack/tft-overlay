import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { TftApiError } from './errors';
import { enterPeek, expandFromPeek } from './peek';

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

describe('api/peek', () => {
  it('enterPeek 无参数调用 enter_peek', async () => {
    await enterPeek();
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenLastCalledWith('enter_peek');
  });

  it('expandFromPeek 无参数调用 expand_from_peek', async () => {
    await expandFromPeek();
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenLastCalledWith('expand_from_peek');
  });

  it('非 Tauri 环境抛 TftApiError(NO_TAURI)，不调用底层 invoke', async () => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    await expect(enterPeek()).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'NO_TAURI',
      command: 'enter_peek',
    });
    await expect(expandFromPeek()).rejects.toBeInstanceOf(TftApiError);
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('底层调用失败包装为 TftApiError(INVOKE_FAILED) 并保留命令名与原始消息', async () => {
    invokeMock.mockRejectedValueOnce(new Error('peek 窗口创建失败'));
    await expect(enterPeek()).rejects.toMatchObject({
      name: 'TftApiError',
      message: 'peek 窗口创建失败',
      code: 'INVOKE_FAILED',
      command: 'enter_peek',
    });

    invokeMock.mockRejectedValueOnce('主窗口显示失败');
    await expect(expandFromPeek()).rejects.toMatchObject({
      name: 'TftApiError',
      message: '主窗口显示失败',
      code: 'INVOKE_FAILED',
      command: 'expand_from_peek',
    });
  });
});
