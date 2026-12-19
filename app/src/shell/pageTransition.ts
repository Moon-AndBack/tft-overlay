/**
 * 页面切换方向：按导航顺序（PAGE_ORDER）判断新页面应从左侧还是右侧滑入。
 * - 前往索引更大的页面（如 阵容 → 英雄）：新页面从右侧滑入（'right'）。
 * - 前往索引更小的页面（如 英雄 → 阵容）：新页面从左侧滑入（'left'）。
 * - 同页（刷新 / 错误重试）或首次挂载（from 为 null）：不滑动，仅淡入（'none'）。
 */
import { PAGE_ORDER } from './nav';
import type { PageId } from './nav';

export type PageTransitionDirection = 'left' | 'right' | 'none';

function pageIndex(id: PageId): number {
  return PAGE_ORDER.findIndex((page) => page.id === id);
}

export function pageTransitionDirection(
  from: PageId | null,
  to: PageId,
): PageTransitionDirection {
  if (from === null || from === to) return 'none';
  const fromIndex = pageIndex(from);
  const toIndex = pageIndex(to);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return 'none';
  return toIndex > fromIndex ? 'right' : 'left';
}
