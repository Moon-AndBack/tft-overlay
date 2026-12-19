/**
 * 贴顶判定：窗口顶边与所在显示器的工作区顶部对齐（物理像素）。
 * 拖动由 snap_guard 的自绘循环 clamp 到工作区顶部，因此贴顶时两者通常完全相等；
 * 容差 1px 用于吸收个别 DPI 取整误差。
 */
import { currentMonitorWorkArea, windowOuterPosition } from '../api';

export const TOP_SNAP_TOLERANCE = 1;

/** 纯判定：窗口顶边是否贴住工作区顶部。 */
export function isTopEdgeSnapped(windowTop: number, workAreaTop: number): boolean {
  if (!Number.isFinite(windowTop) || !Number.isFinite(workAreaTop)) return false;
  return Math.abs(windowTop - workAreaTop) <= TOP_SNAP_TOLERANCE;
}

/** 读取窗口位置与所在显示器工作区并判定是否贴顶；任一读取失败或异常视为未贴顶。 */
export async function isWindowSnappedToTop(): Promise<boolean> {
  try {
    const [position, workArea] = await Promise.all([
      windowOuterPosition(),
      currentMonitorWorkArea(),
    ]);
    if (!position || !workArea) return false;
    return isTopEdgeSnapped(position.y, workArea.y);
  } catch {
    // 查询异常不得冒泡成未处理的 rejection：按未贴顶处理，下次移出会重新查询。
    return false;
  }
}

/**
 * 判定元素是否为可编辑目标（焦点在其中即视为「输入中」）：
 * input / textarea / select，或 contenteditable（"" / "true" / "plaintext-only"）元素及其后代；
 * contenteditable="false" 的子树不算可编辑。
 */
export function isEditableTarget(target: Element | null): boolean {
  if (!target) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  const editable = target.closest('[contenteditable]');
  if (!editable) return false;
  const value = editable.getAttribute('contenteditable');
  return value === '' || value === 'true' || value === 'plaintext-only';
}
