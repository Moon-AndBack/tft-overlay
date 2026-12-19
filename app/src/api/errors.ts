/**
 * Tauri API 层错误类型与消息归一化（对齐旧版 api 封装）。
 */

export type TftApiErrorCode = 'NO_TAURI' | 'BAD_ARGS' | 'BAD_COMMAND' | 'INVOKE_FAILED';

export interface TftApiErrorInfo {
  code?: TftApiErrorCode;
  command?: string;
  cause?: unknown;
}

export class TftApiError extends Error {
  readonly code: TftApiErrorCode;
  readonly command: string;
  override readonly cause: unknown;

  constructor(message: string, info: TftApiErrorInfo = {}) {
    super(message || '未知错误');
    this.name = 'TftApiError';
    this.code = info.code ?? 'INVOKE_FAILED';
    this.command = info.command ?? '';
    this.cause = Object.prototype.hasOwnProperty.call(info, 'cause') ? info.cause : null;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 把任意 reject 值归一化为可展示的错误文本（字符串 / Error.message / 对象.message / String 兜底）。 */
export function normalizeErrorMessage(err: unknown): string {
  if (err === null || err === undefined) return '未知错误';
  if (typeof err === 'string') return err || '未知错误';
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object') {
    const message: unknown = Reflect.get(err, 'message');
    if (typeof message === 'string' && message) return message;
  }
  try {
    return String(err) || '未知错误';
  } catch {
    return '未知错误';
  }
}

/** 可展示错误文本（normalizeErrorMessage 的别名，对齐旧 TFT.api.errorMessage）。 */
export function errorMessage(err: unknown): string {
  return normalizeErrorMessage(err);
}
