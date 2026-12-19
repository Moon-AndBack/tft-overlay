/**
 * Tauri IPC 客户端封装：唯一直接调用 @tauri-apps/api/core 的位置。
 * 运行环境检测只看 window.__TAURI_INTERNALS__（禁止使用 window.__TAURI__）。
 */
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { TftApiError, normalizeErrorMessage } from './errors';

/** 当前是否运行在 Tauri WebView 中（检测 window.__TAURI_INTERNALS__）。 */
export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const internals: unknown = Reflect.get(window, '__TAURI_INTERNALS__');
    if (internals === null || internals === undefined) return false;
    return typeof internals === 'object' || typeof internals === 'function';
  } catch {
    return false;
  }
}

/**
 * 调用 Tauri 命令：
 * - 命令名为空 → TftApiError(code='BAD_COMMAND')
 * - 非 Tauri 环境 → TftApiError('需在 Tauri 应用中运行', code='NO_TAURI')
 * - 调用失败统一包装为 TftApiError(归一化消息, code='INVOKE_FAILED', command, cause)
 */
export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (typeof command !== 'string' || command.trim() === '') {
    throw new TftApiError('命令名必须是非空字符串', {
      code: 'BAD_COMMAND',
      command: String(command || ''),
    });
  }
  if (!isTauriRuntime()) {
    throw new TftApiError('需在 Tauri 应用中运行', { code: 'NO_TAURI', command });
  }
  try {
    if (args === undefined) return await tauriInvoke<T>(command);
    return await tauriInvoke<T>(command, args);
  } catch (err) {
    throw new TftApiError(normalizeErrorMessage(err), {
      code: 'INVOKE_FAILED',
      command,
      cause: err,
    });
  }
}

/** 从对象中挑选已定义且 trim 后非空的字段，值统一转成 trim 后的字符串。 */
export function pickDefined(source: unknown, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (source === null || source === undefined || typeof source !== 'object') return out;
  for (const key of keys) {
    const value: unknown = Reflect.get(source, key);
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text !== '') out[key] = text;
  }
  return out;
}
