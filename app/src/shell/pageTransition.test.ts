import { describe, expect, it } from 'vitest';
import { PAGE_ORDER } from './nav';
import type { PageId } from './nav';
import { pageTransitionDirection } from './pageTransition';

describe('pageTransitionDirection', () => {
  it('首次挂载（from 为 null）不滑动，仅淡入', () => {
    expect(pageTransitionDirection(null, 'comps')).toBe('none');
    expect(pageTransitionDirection(null, 'favorites')).toBe('none');
  });

  it('同页（刷新 / 错误重试）不滑动', () => {
    for (const page of PAGE_ORDER) {
      expect(pageTransitionDirection(page.id, page.id)).toBe('none');
    }
  });

  it('相邻页：前往导航顺序更靠后的页面从右侧滑入，返回从左侧滑入', () => {
    expect(pageTransitionDirection('comps', 'champions')).toBe('right');
    expect(pageTransitionDirection('champions', 'comps')).toBe('left');
    expect(pageTransitionDirection('recommend', 'favorites')).toBe('right');
    expect(pageTransitionDirection('favorites', 'recommend')).toBe('left');
  });

  it('首尾页：首 → 尾为 right，尾 → 首为 left', () => {
    expect(pageTransitionDirection('comps', 'favorites')).toBe('right');
    expect(pageTransitionDirection('favorites', 'comps')).toBe('left');
  });

  it('跨多页：按索引大小而非相邻关系判断方向', () => {
    expect(pageTransitionDirection('comps', 'items')).toBe('right');
    expect(pageTransitionDirection('augments', 'favorites')).toBe('right');
    expect(pageTransitionDirection('items', 'champions')).toBe('left');
    expect(pageTransitionDirection('favorites', 'augments')).toBe('left');
  });

  it('任意两页的方向与导航索引一致，且互为反向', () => {
    const ids: PageId[] = PAGE_ORDER.map((page) => page.id);
    ids.forEach((from, fromIndex) => {
      ids.forEach((to, toIndex) => {
        const expected = fromIndex === toIndex ? 'none' : toIndex > fromIndex ? 'right' : 'left';
        expect(pageTransitionDirection(from, to)).toBe(expected);
        if (from !== to) {
          const reverse = pageTransitionDirection(to, from);
          expect(reverse).toBe(expected === 'right' ? 'left' : 'right');
        }
      });
    });
  });
});
