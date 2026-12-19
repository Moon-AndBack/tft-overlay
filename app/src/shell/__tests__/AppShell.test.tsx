import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeWindow,
  currentMonitorWorkArea,
  enterPeek,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  setAlwaysOnTopWindow,
  setMinSizeLogical,
  setSizeLogical,
  setTrayEnabled,
  settingsGet,
  settingsSet,
  windowOuterPosition,
} from '../../api';
import { ShellProvider, useShell } from '../../state/shell/ShellProvider';
import type { ShellContextValue } from '../../state/shell/ShellProvider';
import { ToastProvider } from '../../state/toast/ToastProvider';
import { AppShell } from '../AppShell';

const pageState = vi.hoisted(() => ({ compsMounts: 0, throwComps: false }));

vi.mock('../../pages/registry', async () => {
  const React = await import('react');
  const CompsPage = () => {
    React.useEffect(() => {
      pageState.compsMounts += 1;
    }, []);
    if (pageState.throwComps) throw new Error('页面崩溃');
    return React.createElement('div', { 'data-testid': 'page-comps' }, 'comps page');
  };
  const make = (name: string) => () =>
    React.createElement('div', { 'data-testid': `page-${name}` }, `${name} page`);
  return {
    PAGE_COMPONENTS: {
      comps: CompsPage,
      champions: make('champions'),
      augments: make('augments'),
      items: make('items'),
      recommend: make('recommend'),
      favorites: make('favorites'),
    },
  };
});

vi.mock('../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api')>();
  return {
    ...actual,
    getWindow: vi.fn(),
    innerLogicalSize: vi.fn(),
    setSizeLogical: vi.fn(),
    setMinSizeLogical: vi.fn(),
    closeWindow: vi.fn(),
    isAlwaysOnTopWindow: vi.fn(),
    setAlwaysOnTopWindow: vi.fn(),
    windowOuterPosition: vi.fn(),
    windowIsMinimized: vi.fn(),
    currentMonitorWorkArea: vi.fn(),
    settingsGet: vi.fn(),
    settingsSet: vi.fn(),
    setTrayEnabled: vi.fn(),
    enterPeek: vi.fn(),
  };
});

const getWindowMock = vi.mocked(getWindow);
const innerLogicalSizeMock = vi.mocked(innerLogicalSize);
const setSizeLogicalMock = vi.mocked(setSizeLogical);
const setMinSizeLogicalMock = vi.mocked(setMinSizeLogical);
const closeWindowMock = vi.mocked(closeWindow);
const isAlwaysOnTopWindowMock = vi.mocked(isAlwaysOnTopWindow);
const setAlwaysOnTopWindowMock = vi.mocked(setAlwaysOnTopWindow);
const outerPositionMock = vi.mocked(windowOuterPosition);
const workAreaMock = vi.mocked(currentMonitorWorkArea);
const settingsGetMock = vi.mocked(settingsGet);
const settingsSetMock = vi.mocked(settingsSet);
const setTrayEnabledMock = vi.mocked(setTrayEnabled);
const enterPeekMock = vi.mocked(enterPeek);

function makeWin() {
  return { setSize: vi.fn(), setMinSize: vi.fn() };
}

interface ShellBox {
  current: ShellContextValue | null;
}

function ShellSpy({ box }: { box: ShellBox }) {
  box.current = useShell();
  return null;
}

function Harness({ box }: { box: ShellBox }) {
  return (
    <ToastProvider>
      <ShellProvider>
        <ShellSpy box={box} />
        <AppShell />
      </ShellProvider>
    </ToastProvider>
  );
}

function renderShell() {
  const box: ShellBox = { current: null };
  const utils = render(<Harness box={box} />);
  return { box, ...utils };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(times = 6): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

function must<T extends Element>(el: T | null): T {
  if (!el) throw new Error('期望元素存在，但未找到');
  return el;
}

beforeEach(() => {
  vi.resetAllMocks();
  pageState.compsMounts = 0;
  pageState.throwComps = false;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  document.body.classList.remove('is-collapsed', 'is-browser');
  getWindowMock.mockReturnValue(makeWin());
  innerLogicalSizeMock.mockResolvedValue({ width: 800, height: 600 });
  setSizeLogicalMock.mockResolvedValue(undefined);
  setMinSizeLogicalMock.mockResolvedValue(undefined);
  closeWindowMock.mockResolvedValue(undefined);
  isAlwaysOnTopWindowMock.mockResolvedValue(true);
  setAlwaysOnTopWindowMock.mockResolvedValue(undefined);
  outerPositionMock.mockResolvedValue({ x: 0, y: 0 });
  workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
  settingsGetMock.mockResolvedValue(null);
  settingsSetMock.mockResolvedValue(undefined);
  setTrayEnabledMock.mockResolvedValue(undefined);
  enterPeekMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  document.body.classList.remove('is-collapsed', 'is-browser');
});

describe('AppShell', () => {
  it('渲染 6 个 tab（顺序固定）并在状态变化时切换指示器文案与错误样式', () => {
    const { box, container } = renderShell();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('data-page-id'))).toEqual([
      'comps',
      'champions',
      'augments',
      'items',
      'recommend',
      'favorites',
    ]);
    expect(screen.getByTestId('page-comps')).toBeInTheDocument();
    expect(container.querySelector('#btn-min')).toBeNull();
    expect(screen.queryByLabelText('最小化')).toBeNull();
    expect(screen.queryByRole('button', { name: '最小化' })).toBeNull();
    expect(container.querySelector('#btn-pin')).not.toBeNull();
    expect(container.querySelector('#btn-collapse')).not.toBeNull();
    expect(container.querySelector('#btn-close')).not.toBeNull();

    const indicator = must(container.querySelector<HTMLElement>('#status-indicator'));
    const statusBox = must(container.querySelector<HTMLElement>('#titlebar-status'));
    expect(indicator).toHaveAttribute('aria-label', '暂无数据');

    act(() => {
      box.current?.setStatus({
        loading: true,
        error: null,
        cache: null,
        meta: null,
        local: false,
        label: '',
      });
    });
    expect(indicator).toHaveAttribute('aria-label', '加载中…');
    expect(indicator).toHaveAttribute('data-state', 'loading');
    expect(indicator).toHaveClass('is-loading');

    act(() => {
      box.current?.setStatus({
        loading: false,
        error: null,
        cache: { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' },
        meta: { patch: '15.1' },
      });
    });
    expect(indicator.getAttribute('aria-label')).toMatch(/^实时数据 · 补丁 15\.1/);
    expect(indicator).toHaveAttribute('data-state', 'live');
    expect(indicator).toHaveClass('is-success');

    act(() => {
      box.current?.setStatus({ error: '加载炸了', cache: null, meta: null });
    });
    expect(indicator).toHaveAttribute('aria-label', '加载失败 · 错误：加载炸了');
    expect(indicator).toHaveClass('is-error');
    expect(statusBox).toHaveClass('has-error');
    expect(statusBox).toHaveAttribute('data-state', 'error');

    act(() => {
      box.current?.setStatus({ error: null, local: true, label: '本地收藏' });
    });
    expect(indicator).toHaveAttribute('aria-label', '本地收藏');
    expect(indicator).toHaveClass('is-success');
    expect(statusBox).not.toHaveClass('has-error');

    act(() => {
      box.current?.setStatus({ local: false, label: '' });
    });
    expect(indicator).toHaveAttribute('aria-label', '暂无数据');
    expect(indicator).toHaveClass('is-idle');
  });

  it('页面切换：按导航顺序左右滑动，导航后重建以重新触发动画，同页刷新仅淡入', async () => {
    renderShell();
    await flush();
    const first = must(document.querySelector('#page-root'));
    expect(first).toHaveClass('page-root', 'page-enter');
    expect(first).not.toHaveClass('page-enter-left', 'page-enter-right');

    fireEvent.click(must(document.querySelector('.nav-tab[data-page-id="champions"]')));
    await flush();
    const second = must(document.querySelector('#page-root'));
    expect(second).toHaveClass('page-root', 'page-enter', 'page-enter-right');
    expect(second).not.toHaveClass('page-enter-left');
    expect(second).not.toBe(first);
    expect(screen.getByTestId('page-champions')).toBeInTheDocument();

    fireEvent.click(must(document.querySelector('.nav-tab[data-page-id="comps"]')));
    await flush();
    const third = must(document.querySelector('#page-root'));
    expect(third).toHaveClass('page-root', 'page-enter', 'page-enter-left');
    expect(third).not.toHaveClass('page-enter-right');
    expect(third).not.toBe(second);
    expect(screen.getByTestId('page-comps')).toBeInTheDocument();

    // 同页刷新（mountKey+1）不滑动：类名回到默认淡入
    fireEvent.click(must(document.querySelector('#btn-refresh')));
    await flush();
    const refreshed = must(document.querySelector('#page-root'));
    expect(refreshed).not.toBe(third);
    expect(refreshed).toHaveClass('page-root', 'page-enter');
    expect(refreshed).not.toHaveClass('page-enter-left', 'page-enter-right');
  });

  it('刷新按钮：执行期间 spinning/disabled，完成恢复；失败 toast「刷新失败：…」并置错误状态', async () => {
    const { box } = renderShell();
    await flush();
    const btn = must(document.querySelector<HTMLButtonElement>('#btn-refresh'));
    const gate = deferred();
    const handler = vi.fn(() => gate.promise);
    act(() => {
      box.current?.registerRefresh(handler);
    });

    fireEvent.click(btn);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();
    expect(btn).toHaveClass('is-spinning');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('title', '正在刷新当前页数据…');

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await flush();
    expect(btn).not.toBeDisabled();
    expect(btn).not.toHaveClass('is-spinning');
    expect(btn).toHaveAttribute('aria-busy', 'false');
    expect(btn).toHaveAttribute('title', '刷新当前页数据');

    act(() => {
      box.current?.registerRefresh(async () => {
        throw new Error('刷新崩了');
      });
    });
    fireEvent.click(btn);
    await flush();
    expect(screen.getByText('刷新失败：刷新崩了')).toHaveClass('toast-error');
    expect(must(document.querySelector('#status-indicator'))).toHaveAttribute(
      'aria-label',
      '加载失败 · 错误：刷新崩了',
    );
    expect(btn).not.toBeDisabled();
  });

  it('折叠态点击其他 tab：先展开再导航；同 tab 只展开不重复挂载；展开失败不切页', async () => {
    const first = renderShell();
    await flush();
    expect(pageState.compsMounts).toBe(1);
    fireEvent.click(must(document.querySelector('#btn-collapse')));
    await flush();
    expect(document.body).toHaveClass('is-collapsed');
    expect(setMinSizeLogicalMock).toHaveBeenCalledWith(490, 44);
    expect(setSizeLogicalMock).toHaveBeenCalledWith(800, 44);

    const championsTab = must(
      document.querySelector<HTMLButtonElement>('.nav-tab[data-page-id="champions"]'),
    );
    fireEvent.click(championsTab);
    await flush();
    expect(setSizeLogicalMock).toHaveBeenLastCalledWith(800, 600);
    expect(setMinSizeLogicalMock).toHaveBeenLastCalledWith(490, 560);
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(screen.getByTestId('page-champions')).toBeInTheDocument();
    expect(championsTab).toHaveClass('is-active');
    first.unmount();

    pageState.compsMounts = 0;
    const second = renderShell();
    await flush();
    expect(pageState.compsMounts).toBe(1);
    fireEvent.click(must(document.querySelector('#btn-collapse')));
    await flush();
    expect(document.body).toHaveClass('is-collapsed');
    fireEvent.click(must(document.querySelector('.nav-tab[data-page-id="comps"]')));
    await flush();
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(screen.getByTestId('page-comps')).toBeInTheDocument();
    expect(pageState.compsMounts).toBe(1);
    second.unmount();

    pageState.compsMounts = 0;
    const third = renderShell();
    await flush();
    fireEvent.click(must(document.querySelector('#btn-collapse')));
    await flush();
    setSizeLogicalMock.mockRejectedValueOnce(new Error('展不开'));
    fireEvent.click(must(document.querySelector('.nav-tab[data-page-id="champions"]')));
    await flush();
    expect(screen.getByText('展开窗口失败：展不开')).toHaveClass('toast-error');
    expect(screen.getByTestId('page-comps')).toBeInTheDocument();
    expect(document.body).toHaveClass('is-collapsed');
    expect(document.querySelector('.nav-tab[data-page-id="comps"]')).toHaveClass('is-active');
    expect(third.box.current?.activePage).toBe('comps');
    third.unmount();
  });

  it('贴顶时鼠标移出：调用 enterPeek 切换到独立指示条窗口；主界面与主窗口尺寸保持不变', async () => {
    renderShell();
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush(12);

    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(document.querySelector('.titlebar')).not.toBeNull();
    expect(document.querySelector('.peek-window')).toBeNull();
    expect(document.querySelector('.peek-bar')).toBeNull();
    expect(setMinSizeLogicalMock).not.toHaveBeenCalled();
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
  });

  it('ErrorBoundary：页面渲染崩溃显示兜底并 toast；点「重新加载」重挂载恢复', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    pageState.throwComps = true;
    const { box } = renderShell();
    await flush();

    const fallback = must(
      document.querySelector('#page-root > .page > .page-scroll > .state-box.state-error'),
    );
    expect(fallback).toBeInTheDocument();
    expect(screen.getByText('加载页面失败')).toBeInTheDocument();
    expect(screen.getByText('页面崩溃')).toHaveClass('state-desc');
    expect(screen.getByText('页面出错：页面崩溃')).toHaveClass('toast-error');
    expect(must(document.querySelector('#status-indicator'))).toHaveAttribute(
      'aria-label',
      '加载失败 · 错误：页面崩溃',
    );

    pageState.throwComps = false;
    const beforeKey = box.current?.mountKey ?? -1;
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flush();
    expect(screen.getByTestId('page-comps')).toBeInTheDocument();
    expect(document.querySelector('.state-box.state-error')).toBeNull();
    expect(box.current?.mountKey).toBe(beforeKey + 1);
    expect(pageState.compsMounts).toBe(1);
    expect(must(document.querySelector('#status-indicator'))).toHaveAttribute(
      'aria-label',
      '暂无数据',
    );
    errorSpy.mockRestore();
  });

  it('TauriBanner：无 Tauri 显示并加 is-browser；Tauri 环境隐藏', async () => {
    const first = renderShell();
    await flush();
    expect(document.querySelector('#tauri-banner')).not.toBeNull();
    expect(document.body).toHaveClass('is-browser');
    first.unmount();

    Reflect.set(window, '__TAURI_INTERNALS__', { invoke: vi.fn() });
    renderShell();
    await flush();
    expect(document.querySelector('#tauri-banner')).toBeNull();
    expect(document.body).not.toHaveClass('is-browser');
  });

  it('标题栏设置：读取持久化的贴顶自动收起开关，切换后写回 SQLite', async () => {
    settingsGetMock.mockResolvedValueOnce('false');
    renderShell();
    await flush();

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    await flush();
    const toggle = screen.getByRole('switch', { name: '贴顶自动收起' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(toggle);
    expect(settingsSetMock).toHaveBeenLastCalledWith('autoCollapseEnabled', 'true');
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
  });

  it('折叠态点击设置：先展开窗口再打开弹层；展开失败保持折叠且不打开', async () => {
    renderShell();
    await flush();
    fireEvent.click(must(document.querySelector('#btn-collapse')));
    await flush();
    expect(document.body).toHaveClass('is-collapsed');

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    await flush();
    expect(setSizeLogicalMock).toHaveBeenLastCalledWith(800, 600);
    expect(setMinSizeLogicalMock).toHaveBeenLastCalledWith(490, 560);
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('switch', { name: '贴顶自动收起' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();

    // 再次折叠后展开失败：窗口保持折叠、弹层不打开、错误 toast 提示。
    fireEvent.click(must(document.querySelector('#btn-collapse')));
    await flush();
    expect(document.body).toHaveClass('is-collapsed');
    setSizeLogicalMock.mockRejectedValueOnce(new Error('展不开'));
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    await flush();
    expect(screen.getByText('展开窗口失败：展不开')).toHaveClass('toast-error');
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull();
    expect(document.body).toHaveClass('is-collapsed');
  });
});
