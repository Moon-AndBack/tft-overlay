import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  currentMonitorWorkArea,
  enterPeek,
  getWindow,
  innerLogicalSize,
  isAlwaysOnTopWindow,
  onPeekExpanded,
  setMinSizeLogical,
  setSizeLogical,
  settingsGet,
  settingsSet,
  windowIsMinimized,
  windowOuterPosition,
  windowOuterSize,
} from '../api';
import { ToastProvider } from '../state/toast/ToastProvider';
import { useWindowChrome } from './useWindowChrome';

const slideWindowYMock = vi.hoisted(() => vi.fn(async () => 'completed' as const));
vi.mock('./windowSlideTween', () => ({ slideWindowY: slideWindowYMock }));

vi.mock('../api', () => ({
  getWindow: vi.fn(),
  innerLogicalSize: vi.fn(),
  setSizeLogical: vi.fn(),
  setMinSizeLogical: vi.fn(),
  closeWindow: vi.fn(),
  isAlwaysOnTopWindow: vi.fn(),
  setAlwaysOnTopWindow: vi.fn(),
  windowOuterPosition: vi.fn(),
  windowOuterSize: vi.fn(),
  currentMonitorWorkArea: vi.fn(),
  settingsGet: vi.fn(),
  settingsSet: vi.fn(),
  enterPeek: vi.fn(),
  onPeekExpanded: vi.fn(),
  windowIsMinimized: vi.fn(),
}));

const getWindowMock = vi.mocked(getWindow);
const innerLogicalSizeMock = vi.mocked(innerLogicalSize);
const setSizeLogicalMock = vi.mocked(setSizeLogical);
const setMinSizeLogicalMock = vi.mocked(setMinSizeLogical);
const isAlwaysOnTopWindowMock = vi.mocked(isAlwaysOnTopWindow);
const outerPositionMock = vi.mocked(windowOuterPosition);
const outerSizeMock = vi.mocked(windowOuterSize);
const workAreaMock = vi.mocked(currentMonitorWorkArea);
const enterPeekMock = vi.mocked(enterPeek);
const onPeekExpandedMock = vi.mocked(onPeekExpanded);
const minimizedMock = vi.mocked(windowIsMinimized);

function wrapper({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

async function flush(times = 40): Promise<void> {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
}

function mockSnapped(y = 0): void {
  outerPositionMock.mockResolvedValue({ x: 0, y });
  workAreaMock.mockResolvedValue({ x: 0, y: 0, width: 1920, height: 1040 });
}

beforeEach(() => {
  vi.resetAllMocks();
  document.body.classList.remove('is-collapsed', 'is-browser');
  getWindowMock.mockReturnValue({ setSize: vi.fn(), setMinSize: vi.fn() });
  innerLogicalSizeMock.mockResolvedValue({ width: 800, height: 600 });
  setSizeLogicalMock.mockResolvedValue(undefined);
  setMinSizeLogicalMock.mockResolvedValue(undefined);
  isAlwaysOnTopWindowMock.mockResolvedValue(true);
  vi.mocked(settingsGet).mockResolvedValue(null);
  vi.mocked(settingsSet).mockResolvedValue(undefined);
  enterPeekMock.mockResolvedValue(undefined);
  minimizedMock.mockResolvedValue(false);
  outerSizeMock.mockResolvedValue({ width: 980, height: 1520 });
  onPeekExpandedMock.mockResolvedValue(() => {});
  slideWindowYMock.mockResolvedValue('completed');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  document.body.classList.remove('is-collapsed', 'is-browser');
});

describe('useWindowChrome 贴顶自动收起（独立指示条窗口）', () => {
  it('贴顶 + 鼠标移出 → 先上滑再调用 enterPeek；主窗口尺寸与折叠状态保持不变', async () => {
    mockSnapped();
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(slideWindowYMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock.mock.calls[0]?.slice(0, 3)).toEqual([0, -1520, 160]);
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(slideWindowYMock.mock.invocationCallOrder[0]).toBeLessThan(
      enterPeekMock.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result.current.collapsed).toBe(false);
    expect(document.body).not.toHaveClass('is-collapsed');
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
    expect(setMinSizeLogicalMock).not.toHaveBeenCalled();
  });

  it('窗口已最小化时鼠标移出不触发 enterPeek，也不读取贴顶', async () => {
    mockSnapped();
    minimizedMock.mockResolvedValue(true);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
    expect(outerPositionMock).not.toHaveBeenCalled();
  });

  it('最小化状态读取失败（null）按非最小化处理：贴顶移出仍触发', async () => {
    mockSnapped();
    minimizedMock.mockResolvedValue(null);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('页面隐藏（visibilityState=hidden）时鼠标移出不触发 enterPeek', async () => {
    mockSnapped();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('未贴顶时鼠标移出不触发', async () => {
    mockSnapped(120);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('位置/工作区读取失败时不触发', async () => {
    outerPositionMock.mockResolvedValue(null);
    workAreaMock.mockResolvedValue(null);
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('开关关闭时不触发；重新开启后移出可触发', async () => {
    mockSnapped();
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    act(() => result.current.setAutoCollapseEnabled(false));
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    act(() => result.current.setAutoCollapseEnabled(true));
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('toggleAutoCollapse 切换开关（默认开启）', async () => {
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    expect(result.current.autoCollapseEnabled).toBe(true);
    act(() => result.current.toggleAutoCollapse());
    expect(result.current.autoCollapseEnabled).toBe(false);
    act(() => result.current.toggleAutoCollapse());
    expect(result.current.autoCollapseEnabled).toBe(true);
  });

  it('拖动中（buttons !== 0）移出不触发', async () => {
    mockSnapped();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement, { buttons: 1 });
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
  });

  it('手动折叠态下移出不触发 enterPeek', async () => {
    mockSnapped();
    const { result } = renderHook(() => useWindowChrome(), { wrapper });
    await flush();
    await act(async () => {
      await result.current.toggleCollapse();
    });
    expect(result.current.collapsed).toBe(true);
    setSizeLogicalMock.mockClear();
    setMinSizeLogicalMock.mockClear();

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).not.toHaveBeenCalled();
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
    expect(setMinSizeLogicalMock).not.toHaveBeenCalled();
  });

  it('鼠标移入只更新指针状态，不再主动恢复主窗口尺寸或展开', async () => {
    mockSnapped();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);

    fireEvent.mouseEnter(document.documentElement);
    fireEvent.mouseMove(document.documentElement);
    await flush();
    expect(enterPeekMock).toHaveBeenCalledTimes(1);
    expect(setSizeLogicalMock).not.toHaveBeenCalled();
    expect(setMinSizeLogicalMock).not.toHaveBeenCalled();
  });
});

describe('useWindowChrome 贴顶自动收起：输入中不收起', () => {
  function mountEditable(kind: 'input' | 'textarea' | 'contenteditable'): HTMLElement {
    const el: HTMLElement =
      kind === 'input'
        ? document.createElement('input')
        : kind === 'textarea'
          ? document.createElement('textarea')
          : document.createElement('div');
    if (kind === 'contenteditable') {
      el.setAttribute('contenteditable', 'true');
      el.tabIndex = -1; // jsdom 不把 contenteditable 视为可聚焦，测试中补 tabindex
    }
    document.body.appendChild(el);
    el.focus();
    expect(document.activeElement).toBe(el);
    return el;
  }

  it.each(['input', 'textarea', 'contenteditable'] as const)(
    '焦点在 %s 时 mouseleave 不触发 enterPeek',
    async (kind) => {
      mockSnapped();
      renderHook(() => useWindowChrome(), { wrapper });
      await flush();

      mountEditable(kind);
      fireEvent.mouseLeave(document.documentElement);
      await flush();

      expect(enterPeekMock).not.toHaveBeenCalled();
    },
  );

  it('焦点在普通元素（button）时仍触发', async () => {
    mockSnapped();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();
    expect(document.activeElement).toBe(button);

    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });

  it('失焦后恢复正常触发', async () => {
    mockSnapped();
    renderHook(() => useWindowChrome(), { wrapper });
    await flush();

    const input = mountEditable('input');
    fireEvent.mouseLeave(document.documentElement);
    await flush();
    expect(enterPeekMock).not.toHaveBeenCalled();

    input.blur();
    fireEvent.mouseEnter(document.documentElement);
    fireEvent.mouseLeave(document.documentElement);
    await flush();

    expect(enterPeekMock).toHaveBeenCalledTimes(1);
  });
});
