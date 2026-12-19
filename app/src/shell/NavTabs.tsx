import type { ComponentType } from 'react';
import {
  AugmentsIcon,
  ChampionsIcon,
  CompsIcon,
  FavoritesIcon,
  ItemsIcon,
  RecommendIcon,
} from '../components/ui/icons';
import { PAGE_ORDER } from './nav';
import type { PageId } from './nav';

export interface NavTabsProps {
  activePage: PageId;
  onSelect: (id: PageId) => void;
}

const NAV_ICONS: Record<PageId, ComponentType> = {
  comps: CompsIcon,
  champions: ChampionsIcon,
  augments: AugmentsIcon,
  items: ItemsIcon,
  recommend: RecommendIcon,
  favorites: FavoritesIcon,
};

/**
 * 标题栏内导航：6 个紧凑图标按钮（对齐旧 buildNav / updateNavActive 的 DOM 与 aria 状态）。
 * 按钮不带 data-tauri-drag-region；折叠态先展开的逻辑由上层在 onSelect 中处理。
 */
export function NavTabs({ activePage, onSelect }: NavTabsProps) {
  return (
    <nav className="nav-tabs" id="nav-tabs" aria-label="页面导航">
      {PAGE_ORDER.map((page) => {
        const Icon = NAV_ICONS[page.id];
        const active = page.id === activePage;
        return (
          <button
            key={page.id}
            type="button"
            className={active ? 'nav-tab is-active' : 'nav-tab'}
            role="tab"
            data-page-id={page.id}
            aria-selected={active}
            aria-current={active ? 'page' : undefined}
            title={page.title}
            aria-label={page.title}
            onClick={() => onSelect(page.id)}
          >
            <span className="nav-icon" aria-hidden="true">
              <Icon />
            </span>
          </button>
        );
      })}
    </nav>
  );
}
