/**
 * 用户设置命令封装（settings_get / settings_set，SQLite settings 表）。
 * - settingsGet：读取字符串设置；未设置 / 后端返回非字符串时归一为 null。
 * - settingsSet：写入/覆盖一项设置。
 * 非 Tauri 环境由 invoke 统一抛 NO_TAURI 可读错误，调用方决定回退策略。
 */
import { invoke } from './client';

/** 读取一项设置；不存在或返回值非法时返回 null。 */
export async function settingsGet(key: string): Promise<string | null> {
  const value = await invoke<string | null>('settings_get', { key });
  return typeof value === 'string' ? value : null;
}

/** 写入/覆盖一项设置。 */
export async function settingsSet(key: string, value: string): Promise<void> {
  await invoke<null>('settings_set', { key, value });
}
