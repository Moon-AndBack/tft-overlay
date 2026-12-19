import type { ComponentType } from 'react';
import type { PageId, PageParams } from '../shell/nav';
import { CompsPage } from './comps';
import { ChampionsPage } from './champions';
import { AugmentsPage } from './augments';
import { ItemsPage } from './items';
import { RecommendPage } from './recommend';
import { FavoritesPage } from './favorites';

export type PageComponent = ComponentType<{ params: PageParams }>;

/** 6 个固定页面的占位组件映射（M4 起逐页替换为完整实现）。 */
export const PAGE_COMPONENTS: Record<PageId, PageComponent> = {
  comps: CompsPage,
  champions: ChampionsPage,
  augments: AugmentsPage,
  items: ItemsPage,
  recommend: RecommendPage,
  favorites: FavoritesPage,
};
