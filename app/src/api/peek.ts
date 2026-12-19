/**
 * 贴顶指示条窗口命令封装（Rust 侧 peek 小窗口，无参数）：
 * - enterPeek：主窗口保持尺寸/位置，显示并定位 peek 指示条窗口后隐藏主窗口；
 * - expandFromPeek：隐藏 peek 窗口，显示并聚焦主窗口。
 * 非 Tauri 环境由 invoke 统一抛 NO_TAURI 可读错误；调用失败包装为 TftApiError(INVOKE_FAILED)。
 */
import { invoke } from './client';

/** 进入贴顶自动收起：显示 20px 指示条小窗口并隐藏主窗口。 */
export async function enterPeek(): Promise<void> {
  await invoke<null>('enter_peek');
}

/** 从贴顶指示条展开：隐藏指示条窗口，显示并聚焦主窗口。 */
export async function expandFromPeek(): Promise<void> {
  await invoke<null>('expand_from_peek');
}
