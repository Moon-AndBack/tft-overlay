/**
 * 托盘自绘菜单命令封装（Rust 侧 main-tray / tray-menu）：
 * - trayShowMain：隐藏托盘菜单并显示/聚焦主窗口（若处于贴顶收起则先收起 peek）；
 * - trayQuit：真正退出应用（仅托盘菜单「退出」触发）；
 * - trayMenuHide：隐藏自绘托盘菜单窗口（Esc / 失焦时调用）；
 * - setTrayEnabled：启用/禁用系统托盘图标（禁用后关闭主窗口直接退出应用）。
 * 非 Tauri 环境由 invoke 统一抛 NO_TAURI 可读错误；调用失败包装为 TftApiError(INVOKE_FAILED)。
 */
import { invoke } from './client';

/** 隐藏托盘菜单并显示/聚焦主窗口。 */
export async function trayShowMain(): Promise<void> {
  await invoke<null>('tray_show_main');
}

/** 真正退出应用（隐藏到托盘状态下的唯一退出入口）。 */
export async function trayQuit(): Promise<void> {
  await invoke<null>('tray_quit');
}

/** 隐藏自绘托盘菜单窗口。 */
export async function trayMenuHide(): Promise<void> {
  await invoke<null>('tray_menu_hide');
}

/** 启用/禁用系统托盘图标（禁用后关闭主窗口直接退出应用）。 */
export async function setTrayEnabled(enabled: boolean): Promise<void> {
  await invoke<null>('tray_set_enabled', { enabled });
}
