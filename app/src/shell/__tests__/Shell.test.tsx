import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildStatusView } from '../../lib/statusModel';
import { NavTabs } from '../NavTabs';
import { PageScroll } from '../PageScroll';
import { StatusCluster } from '../StatusCluster';
import { TauriBanner } from '../TauriBanner';
import { TitleBar } from '../TitleBar';
import { WindowButtons } from '../WindowButtons';
import { PAGE_ORDER, PAGE_TITLES, isPageId } from '../nav';

function must<T extends Element>(el: T | null): T {
  if (!el) throw new Error('期望元素存在，但未找到');
  return el;
}

describe('shell/nav', () => {
  it('PAGE_ORDER 固定 6 页、顺序与标题对齐旧版', () => {
    expect(PAGE_ORDER.map((page) => page.id)).toEqual([
      'comps',
      'champions',
      'augments',
      'items',
      'recommend',
      'favorites',
    ]);
    expect(PAGE_ORDER.map((page) => page.title)).toEqual([
      '阵容',
      '英雄',
      '强化符文',
      '装备',
      '搭配推荐',
      '收藏对比',
    ]);
    expect(PAGE_TITLES).toEqual({
      comps: '阵容',
      champions: '英雄',
      augments: '强化符文',
      items: '装备',
      recommend: '搭配推荐',
      favorites: '收藏对比',
    });
  });

  it('isPageId 只接受 6 个页面 id', () => {
    for (const page of PAGE_ORDER) expect(isPageId(page.id)).toBe(true);
    expect(isPageId('unknown')).toBe(false);
    expect(isPageId('')).toBe(false);
    expect(isPageId(null)).toBe(false);
    expect(isPageId(undefined)).toBe(false);
    expect(isPageId(1)).toBe(false);
  });
});

describe('NavTabs', () => {
  it('渲染 6 个图标 tab，aria 状态与点击回调正确', () => {
    const onSelect = vi.fn();
    const { container, rerender } = render(<NavTabs activePage="augments" onSelect={onSelect} />);

    const nav = screen.getByRole('navigation', { name: '页面导航' });
    expect(nav).toHaveClass('nav-tabs');
    expect(nav).toHaveAttribute('id', 'nav-tabs');
    expect(nav).not.toHaveAttribute('data-tauri-drag-region');

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(6);
    tabs.forEach((tab, index) => {
      const expected = PAGE_ORDER[index];
      expect(tab).toHaveAttribute('type', 'button');
      expect(tab).toHaveAttribute('data-page-id', expected.id);
      expect(tab).toHaveAttribute('title', expected.title);
      expect(tab).toHaveAttribute('aria-label', expected.title);
      expect(tab).not.toHaveAttribute('data-tauri-drag-region');
      const icon = must(tab.querySelector('.nav-icon'));
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      expect(icon.querySelector('svg')).not.toBeNull();
    });

    const active = tabs[2];
    expect(active).toHaveClass('nav-tab', 'is-active');
    expect(active).toHaveAttribute('aria-selected', 'true');
    expect(active).toHaveAttribute('aria-current', 'page');
    tabs.forEach((tab, index) => {
      expect(tab).toHaveAttribute('aria-selected', String(index === 2));
      if (index === 2) expect(tab).toHaveAttribute('aria-current', 'page');
      else expect(tab).not.toHaveAttribute('aria-current');
    });

    fireEvent.click(tabs[4]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('recommend');
    expect(container.querySelectorAll('.nav-tab.is-active')).toHaveLength(1);

    // activePage 变化后 is-active 从旧 tab 平滑移交到新 tab（边框/图标颜色的过渡由 CSS 负责）
    rerender(<NavTabs activePage="items" onSelect={onSelect} />);
    expect(must(container.querySelector('.nav-tab[data-page-id="augments"]'))).not.toHaveClass(
      'is-active',
    );
    expect(must(container.querySelector('.nav-tab[data-page-id="augments"]'))).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(must(container.querySelector('.nav-tab[data-page-id="items"]'))).toHaveClass('is-active');
    expect(must(container.querySelector('.nav-tab[data-page-id="items"]'))).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(container.querySelectorAll('.nav-tab.is-active')).toHaveLength(1);
  });
});

describe('StatusCluster', () => {
  it('实时/错误/空闲状态与刷新按钮的类名、aria 与回调对齐旧实现', () => {
    const onRefresh = vi.fn();
    const liveView = buildStatusView({
      loading: false,
      error: null,
      cache: { fromCache: false, cachedAt: '2026-12-17T08:00:00Z' },
      meta: { patch: '15.1' },
    });
    const { container, rerender } = render(
      <StatusCluster statusView={liveView} refreshBusy={false} onRefresh={onRefresh} />,
    );

    const box = must(container.querySelector<HTMLDivElement>('#titlebar-status'));
    expect(box).toHaveClass('titlebar-status');
    expect(box).not.toHaveClass('has-error');
    expect(box).toHaveAttribute('data-state', 'live');
    expect(box).toHaveAttribute('title', liveView.title);

    const indicator = must(container.querySelector<HTMLSpanElement>('#status-indicator'));
    expect(indicator).toHaveClass('status-indicator', 'is-success');
    expect(indicator).not.toHaveClass('is-idle');
    expect(indicator.className).toBe('status-indicator is-success');
    expect(indicator).toHaveAttribute('role', 'status');
    expect(indicator).toHaveAttribute('aria-live', 'polite');
    expect(indicator).toHaveAttribute('aria-label', liveView.fullText);
    expect(indicator).toHaveAttribute('title', liveView.title);
    expect(indicator).toHaveAttribute('data-state', 'live');

    const btn = must(container.querySelector<HTMLButtonElement>('#btn-refresh'));
    expect(btn).toHaveClass('titlebar-refresh');
    expect(btn).not.toHaveClass('is-spinning');
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'false');
    expect(btn).toHaveAttribute('title', '刷新当前页数据');
    expect(btn).toHaveAttribute('aria-label', '刷新当前页数据');
    fireEvent.click(btn);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    const errorView = buildStatusView({ loading: false, error: '网络超时', cache: null, meta: null });
    rerender(<StatusCluster statusView={errorView} refreshBusy onRefresh={onRefresh} />);
    expect(box).toHaveClass('titlebar-status', 'has-error');
    expect(box).toHaveAttribute('data-state', 'error');
    expect(box).toHaveAttribute('title', '加载失败 · 错误：网络超时');
    expect(indicator).toHaveClass('status-indicator', 'is-error');
    expect(indicator).toHaveAttribute('aria-label', '加载失败 · 错误：网络超时');
    expect(indicator).toHaveAttribute('data-state', 'error');
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('titlebar-refresh', 'is-spinning');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('title', '正在刷新当前页数据…');
    fireEvent.click(btn);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // 缓存回退（fromCache）不是错误：圆点仍是成功色，外壳无 has-error。
    const cacheView = buildStatusView({
      cache: { fromCache: true, cachedAt: '2026-12-17T08:00:00Z' },
    });
    rerender(<StatusCluster statusView={cacheView} refreshBusy={false} onRefresh={onRefresh} />);
    expect(box).not.toHaveClass('has-error');
    expect(box).toHaveAttribute('data-state', 'cache');
    expect(indicator).toHaveClass('status-indicator', 'is-success');
    expect(indicator).not.toHaveClass('is-error');
    expect(indicator).toHaveAttribute('data-state', 'cache');

    const idleView = buildStatusView({});
    rerender(<StatusCluster statusView={idleView} refreshBusy={false} onRefresh={onRefresh} />);
    expect(box).not.toHaveClass('has-error');
    expect(box).toHaveAttribute('data-state', 'idle');
    expect(indicator).toHaveClass('status-indicator', 'is-idle');
    expect(indicator).toHaveAttribute('aria-label', '暂无数据');
    expect(indicator).toHaveAttribute('data-state', 'idle');
    expect(btn).not.toBeDisabled();
  });
});

describe('WindowButtons', () => {
  it('置顶/收起/关闭的文案、类名、顺序与回调正确；不再有最小化按钮', () => {
    const onTogglePin = vi.fn();
    const onToggleCollapse = vi.fn();
    const onClose = vi.fn();
    const { container, rerender } = render(
      <WindowButtons
        pinned={false}
        collapsed={false}
        onTogglePin={onTogglePin}
        onToggleCollapse={onToggleCollapse}
        onClose={onClose}
      />,
    );

    const actions = must(container.querySelector<HTMLDivElement>('.titlebar-actions'));
    expect(actions).not.toHaveAttribute('data-tauri-drag-region');
    expect(Array.from(actions.children).map((el) => el.id)).toEqual([
      'btn-pin',
      'btn-collapse',
      'btn-close',
    ]);
    expect(container.querySelector('#btn-min')).toBeNull();
    expect(screen.queryByLabelText('最小化')).toBeNull();
    expect(screen.queryByRole('button', { name: '最小化' })).toBeNull();

    const pin = must(container.querySelector<HTMLButtonElement>('#btn-pin'));
    expect(pin).toHaveClass('titlebar-btn', 'pin-btn');
    expect(pin).not.toHaveClass('is-active');
    expect(pin).toHaveAttribute('aria-pressed', 'false');
    expect(pin).toHaveAttribute('title', '窗口置顶：已关闭（点击开启置顶）');
    expect(pin.querySelector('.pin-label')).toHaveTextContent('未置顶');
    expect(pin).not.toBeDisabled();
    expect(pin).not.toHaveAttribute('data-tauri-drag-region');
    fireEvent.click(pin);
    expect(onTogglePin).toHaveBeenCalledTimes(1);

    const collapse = must(container.querySelector<HTMLButtonElement>('#btn-collapse'));
    expect(collapse).toHaveClass('titlebar-btn', 'collapse-btn');
    expect(collapse).toHaveAttribute('title', '收起为标题栏');
    expect(collapse).toHaveAttribute('aria-label', '收起为标题栏');
    expect(collapse).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapse);
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);

    const close = must(container.querySelector<HTMLButtonElement>('#btn-close'));
    expect(close).toHaveClass('titlebar-btn', 'close-btn');
    expect(close).toHaveAttribute('title', '关闭');
    expect(close).toHaveAttribute('aria-label', '关闭');
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <WindowButtons
        pinned
        collapsed
        pinBusy
        onTogglePin={onTogglePin}
        onToggleCollapse={onToggleCollapse}
        onClose={onClose}
      />,
    );
    expect(pin).toHaveClass('titlebar-btn', 'pin-btn', 'is-active');
    expect(pin).toHaveAttribute('aria-pressed', 'true');
    expect(pin).toHaveAttribute('title', '窗口置顶：已开启（点击取消置顶）');
    expect(pin.querySelector('.pin-label')).toHaveTextContent('已置顶');
    expect(pin).toBeDisabled();
    fireEvent.click(pin);
    expect(onTogglePin).toHaveBeenCalledTimes(1);
    expect(collapse).toHaveAttribute('title', '展开窗口');
    expect(collapse).toHaveAttribute('aria-label', '展开窗口');
    expect(collapse).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('TitleBar', () => {
  it('拖拽属性仅在 header/品牌区/标题上，各子区回调正确透传', () => {
    const onSelectPage = vi.fn();
    const onRefresh = vi.fn();
    const onTogglePin = vi.fn();
    const onToggleCollapse = vi.fn();
    const onClose = vi.fn();
    const onAutoCollapseChange = vi.fn();
    const statusView = buildStatusView({ loading: false, local: true, label: '本地收藏' });
    const { container } = render(
      <TitleBar
        activePage="favorites"
        statusView={statusView}
        refreshBusy={false}
        pinned
        collapsed={false}
        autoCollapseEnabled
        onAutoCollapseChange={onAutoCollapseChange}
        onSelectPage={onSelectPage}
        onRefresh={onRefresh}
        onTogglePin={onTogglePin}
        onToggleCollapse={onToggleCollapse}
        onClose={onClose}
      />,
    );

    const header = must(container.querySelector<HTMLElement>('header.titlebar'));
    const dragEls = Array.from(container.querySelectorAll('[data-tauri-drag-region]'));
    expect(dragEls).toHaveLength(4);
    expect(dragEls.map((el) => el.className)).toEqual([
      'titlebar',
      'titlebar-brand',
      'brand-mark',
      'titlebar-title',
    ]);
    for (const el of dragEls) expect(el).toHaveAttribute('data-tauri-drag-region', '');
    expect(header).toContainElement(must(container.querySelector('.titlebar-brand')));

    const brandMark = must(container.querySelector('.brand-mark'));
    expect(brandMark).toHaveAttribute('aria-hidden', 'true');
    expect(brandMark.querySelector('svg')).not.toBeNull();
    expect(must(container.querySelector('.titlebar-title'))).toHaveTextContent('TFT 助手');

    const nav = must(container.querySelector('#nav-tabs'));
    expect(nav).not.toHaveAttribute('data-tauri-drag-region');
    expect(must(container.querySelector('#titlebar-status'))).not.toHaveAttribute('data-tauri-drag-region');
    expect(must(container.querySelector('.titlebar-actions'))).not.toHaveAttribute('data-tauri-drag-region');
    expect(container.querySelectorAll('#nav-tabs [data-tauri-drag-region]')).toHaveLength(0);
    expect(container.querySelectorAll('#titlebar-status [data-tauri-drag-region]')).toHaveLength(0);
    expect(container.querySelectorAll('.titlebar-actions [data-tauri-drag-region]')).toHaveLength(0);

    expect(screen.getAllByRole('tab')).toHaveLength(6);
    const favoritesTab = must(container.querySelector<HTMLButtonElement>('.nav-tab[data-page-id="favorites"]'));
    expect(favoritesTab).toHaveClass('is-active');
    expect(favoritesTab).toHaveAttribute('aria-current', 'page');
    fireEvent.click(must(container.querySelector<HTMLButtonElement>('.nav-tab[data-page-id="items"]')));
    expect(onSelectPage).toHaveBeenCalledWith('items');

    fireEvent.click(must(container.querySelector('#btn-refresh')));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    fireEvent.click(must(container.querySelector('#btn-pin')));
    expect(onTogglePin).toHaveBeenCalledTimes(1);
    fireEvent.click(must(container.querySelector('#btn-collapse')));
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
    expect(container.querySelector('#btn-min')).toBeNull();
    expect(screen.queryByLabelText('最小化')).toBeNull();
    fireEvent.click(must(container.querySelector('#btn-close')));
    expect(onClose).toHaveBeenCalledTimes(1);

    const settingsBtn = must(container.querySelector<HTMLButtonElement>('#btn-settings'));
    expect(settingsBtn).toHaveAttribute('aria-label', '设置');
    expect(settingsBtn).not.toHaveAttribute('data-tauri-drag-region');
    fireEvent.click(settingsBtn);
    const autoCollapseSwitch = screen.getByRole('switch', { name: '贴顶自动收起' });
    fireEvent.click(autoCollapseSwitch);
    expect(onAutoCollapseChange).toHaveBeenCalledWith(false);
    fireEvent.keyDown(autoCollapseSwitch, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();

    const indicator = must(container.querySelector('#status-indicator'));
    expect(indicator).toHaveClass('status-indicator', 'is-success');
    expect(indicator).toHaveAttribute('aria-label', '本地收藏');
  });
});

describe('TauriBanner', () => {
  it('visible=false 不渲染，visible=true 显示旧版提示文案', () => {
    const { container, rerender } = render(<TauriBanner visible={false} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<TauriBanner visible />);
    const banner = screen.getByRole('alert');
    expect(banner).toHaveClass('tauri-banner');
    expect(banner).toHaveAttribute('id', 'tauri-banner');
    expect(banner).toHaveTextContent('需在 Tauri 应用中运行：请通过 TFT 助手桌面端打开本界面。');
  });
});

describe('PageScroll', () => {
  it('合并 className、透传属性并转发 ref', () => {
    const ref = createRef<HTMLDivElement>();
    const { rerender } = render(
      <PageScroll ref={ref} className="comps-page" data-testid="scroll" aria-label="滚动区">
        <div>内容</div>
      </PageScroll>,
    );
    const el = screen.getByTestId('scroll');
    expect(el).toHaveClass('page-scroll', 'comps-page');
    expect(el.className).toBe('page-scroll comps-page');
    expect(el).toHaveAttribute('aria-label', '滚动区');
    expect(el).toHaveTextContent('内容');
    expect(ref.current).toBe(el);

    rerender(
      <PageScroll ref={ref} aria-label="滚动区">
        <div>内容</div>
      </PageScroll>,
    );
    expect(el.className).toBe('page-scroll');
    expect(el).toHaveAttribute('aria-label', '滚动区');
    expect(ref.current).toBe(el);
  });
});
