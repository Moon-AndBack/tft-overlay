import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { isTauriRuntime, invoke, pickDefined } from './client';
import { TftApiError, errorMessage, normalizeErrorMessage } from './errors';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(tauriInvoke);

function enableRuntime(): void {
  Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
}

beforeEach(() => {
  invokeMock.mockReset();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

describe('errors', () => {
  it('normalizeErrorMessage / errorMessage 覆盖字符串、Error、对象 message 与兜底', () => {
    expect(normalizeErrorMessage(null)).toBe('未知错误');
    expect(normalizeErrorMessage(undefined)).toBe('未知错误');
    expect(normalizeErrorMessage('')).toBe('未知错误');
    expect(normalizeErrorMessage('后端错误')).toBe('后端错误');
    expect(normalizeErrorMessage(new Error('网络断开'))).toBe('网络断开');
    expect(normalizeErrorMessage({ message: '对象错误' })).toBe('对象错误');
    expect(normalizeErrorMessage({ message: '' })).toBe('[object Object]');
    expect(normalizeErrorMessage(42)).toBe('42');
    expect(errorMessage('x')).toBe('x');
    const throwing = {
      toString(): string {
        throw new Error('boom');
      },
    };
    expect(normalizeErrorMessage(throwing)).toBe('未知错误');
  });

  it('TftApiError 带 name / code / command / cause 默认值', () => {
    const err = new TftApiError('失败', { code: 'BAD_ARGS', command: 'cmd', cause: 'why' });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(TftApiError);
    expect(err.name).toBe('TftApiError');
    expect(err.message).toBe('失败');
    expect(err.code).toBe('BAD_ARGS');
    expect(err.command).toBe('cmd');
    expect(err.cause).toBe('why');

    const fallback = new TftApiError('');
    expect(fallback.message).toBe('未知错误');
    expect(fallback.code).toBe('INVOKE_FAILED');
    expect(fallback.command).toBe('');
    expect(fallback.cause).toBeNull();
  });
});

describe('pickDefined', () => {
  it('剔除 undefined / null / 空串并 trim 后按字符串保留', () => {
    const out = pickDefined(
      { a: '  x ', b: '', c: null, d: undefined, e: 0, f: '   ', g: false },
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    );
    expect(out).toEqual({ a: 'x', e: '0', g: 'false' });
    expect(pickDefined(null, ['a'])).toEqual({});
    expect(pickDefined('not-object', ['a'])).toEqual({});
  });
});

describe('isTauriRuntime', () => {
  it('仅检测 window.__TAURI_INTERNALS__', () => {
    expect(isTauriRuntime()).toBe(false);
    Reflect.set(window, '__TAURI__', { core: { invoke: vi.fn() } });
    expect(isTauriRuntime()).toBe(false);
    Reflect.deleteProperty(window, '__TAURI__');
    enableRuntime();
    expect(isTauriRuntime()).toBe(true);
  });
});

describe('invoke', () => {
  it('命令名为空 → BAD_COMMAND 且不调用底层 invoke', async () => {
    enableRuntime();
    await expect(invoke('', {})).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'BAD_COMMAND',
      message: '命令名必须是非空字符串',
    });
    await expect(invoke('   ')).rejects.toMatchObject({ code: 'BAD_COMMAND' });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('无 Tauri 运行时 → NO_TAURI', async () => {
    await expect(invoke('opgg_comps', { region: 'kr' })).rejects.toMatchObject({
      name: 'TftApiError',
      code: 'NO_TAURI',
      command: 'opgg_comps',
      message: '需在 Tauri 应用中运行',
    });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it('运行在 Tauri 中：透传命令与参数，省略无参数调用', async () => {
    enableRuntime();
    invokeMock.mockResolvedValueOnce({ ok: true });
    await expect(invoke<{ ok: boolean }>('opgg_comps', { region: 'kr' })).resolves.toEqual({
      ok: true,
    });
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_comps', { region: 'kr' });

    invokeMock.mockResolvedValueOnce('done');
    await expect(invoke<string>('opgg_augments')).resolves.toBe('done');
    expect(invokeMock).toHaveBeenLastCalledWith('opgg_augments');
  });

  it('底层 reject 包装为 INVOKE_FAILED 并归一化消息、保留 cause', async () => {
    enableRuntime();
    invokeMock.mockRejectedValueOnce('后端不可用');
    let caught: unknown = null;
    try {
      await invoke('opgg_comps', {});
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(TftApiError);
    const apiErr = caught as TftApiError;
    expect(apiErr.code).toBe('INVOKE_FAILED');
    expect(apiErr.command).toBe('opgg_comps');
    expect(apiErr.message).toBe('后端不可用');
    expect(apiErr.cause).toBe('后端不可用');

    invokeMock.mockRejectedValueOnce(new Error('超时'));
    await expect(invoke('opgg_champions', {})).rejects.toMatchObject({
      code: 'INVOKE_FAILED',
      command: 'opgg_champions',
      message: '超时',
    });
  });
});
