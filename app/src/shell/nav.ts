/**
 * 壳层导航常量与类型：6 个页面及其顺序。
 */

export type PageId = 'comps' | 'champions' | 'augments' | 'items' | 'recommend' | 'favorites';

export interface PageOrderItem {
  id: PageId;
  title: string;
}

export const PAGE_ORDER: PageOrderItem[] = [
  { id: 'comps', title: '阵容' },
  { id: 'champions', title: '英雄' },
  { id: 'augments', title: '强化符文' },
  { id: 'items', title: '装备' },
  { id: 'recommend', title: '搭配推荐' },
  { id: 'favorites', title: '收藏对比' },
];

/** 页面名（与旧 PAGE_ORDER 的 title 逐字一致）。 */
export const PAGE_TITLES: Record<PageId, string> = {
  comps: '阵容',
  champions: '英雄',
  augments: '强化符文',
  items: '装备',
  recommend: '搭配推荐',
  favorites: '收藏对比',
};

/**
 * 路由参数：同时兼容旧版扁平形态（navigate('favorites', { view: 'compare' })、
 * navigate('recommend', { tab: 'craft' | 'match' })）与嵌套形态。
 */
export interface PageParams {
  /** 旧扁平形态：收藏页对比视图（navigate('favorites', { view: 'compare' })）。 */
  view?: 'compare';
  /** 旧扁平形态：搭配推荐初始子标签（navigate('recommend', { tab: ... })）。 */
  tab?: 'craft' | 'match';
  favorites?: {
    section?: 'bigData' | 'myPlans';
    view?: 'list' | 'compare' | 'detail' | 'planEdit';
    ids?: string[];
    planId?: string;
    compImport?: { comp: unknown; positioning?: unknown; name?: string };
  };
  recommend?: { tab?: 'craft' | 'match' };
}

/** 运行时判断任意值是否为合法页面 id。 */
export function isPageId(x: unknown): x is PageId {
  return typeof x === 'string' && PAGE_ORDER.some((page) => page.id === x);
}
