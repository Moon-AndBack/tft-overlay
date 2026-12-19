import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expandFromPeek } from '../../api';
import { PEEK_EXIT_DURATION_MS, PeekWindow, isPeekQuery } from '../PeekWindow';

vi.mock('../../api', () => ({ expandFromPeek: vi.fn() }));

const expandFromPeekMock = vi.mocked(expandFromPeek);

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** 推进上滑淡出计时器并冲刷 expandFromPeek 的微任务。 */
async function advanceExit(ms = PEEK_EXIT_DURATION_MS): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  expandFromPeekMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('isPeekQuery 入口分流判定', () => {
  it('search 含 peek 参数即为指示条窗口入口', () => {
    expect(isPeekQuery('?peek=1')).toBe(true);
    expect(isPeekQuery('?peek')).toBe(true);
    expect(isPeekQuery('?foo=1&peek=0')).toBe(true);
  });

  it('无 peek 参数或空串不是指示条入口', () => {
    expect(isPeekQuery('')).toBe(false);
    expect(isPeekQuery('?foo=1')).toBe(false);
    expect(isPeekQuery('?peekt=1')).toBe(false);
  });
});

describe('PeekWindow', () => {
  function getBar(): HTMLElement {
    return screen.getByRole('button', { name: '展开窗口' });
  }

  it('显示「TFT 助手」文字与居中的下拉箭头，不渲染品牌图标', () => {
    const { container } = render(<PeekWindow />);

    expect(screen.getByText('TFT 助手')).toBeInTheDocument();

    const bar = getBar();
    const chevron = container.querySelector('svg[data-peek-chevron]');
    expect(chevron).not.toBeNull();
    expect(chevron).toHaveAttribute('aria-hidden', 'true');
    expect(chevron).toHaveAttribute('width', '12');
    expect(chevron).toHaveAttribute('height', '12');
    expect(chevron).toHaveAttribute('viewBox', '0 0 12 12');
    expect(chevron).toHaveAttribute('stroke-width', '1.5');
    expect(chevron?.parentElement).toBe(bar);
    expect(container.querySelector('.brand-mark')).toBeNull();
    expect(bar.lastElementChild).toBe(chevron);
  });

  it('保留整条拖动区，并提供可聚焦的展开命中区；挂载时不带 is-leaving', () => {
    render(<PeekWindow />);

    const bar = getBar();
    expect(bar).toHaveClass('peek-window');
    expect(bar).not.toHaveClass('is-leaving');
    expect(bar).toHaveAttribute('data-tauri-drag-region');
    expect(bar).toHaveAttribute('tabindex', '0');
    expect(bar).toHaveAttribute('title', '展开窗口');
  });

  it('退出动画时长常量为 90ms', () => {
    expect(PEEK_EXIT_DURATION_MS).toBe(90);
  });

  it('点击整条（含文字与箭头）先播放上滑淡出，约 90ms 后才调 expandFromPeek', async () => {
    const { container } = render(<PeekWindow />);
    const bar = getBar();

    fireEvent.click(screen.getByText('TFT 助手'));
    expect(bar).toHaveClass('is-leaving');
    expect(expandFromPeekMock).not.toHaveBeenCalled();

    vi.advanceTimersByTime(89);
    expect(expandFromPeekMock).not.toHaveBeenCalled();
    await advanceExit(1);
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);

    const chevron = container.querySelector('svg[data-peek-chevron]');
    if (!(chevron instanceof SVGElement)) throw new Error('未找到下拉箭头');
    fireEvent.click(chevron);
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);

    fireEvent.click(getBar());
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(3);
  });

  it('键盘 Enter/Space 走退出动画后触发 expandFromPeek，其它键不触发', async () => {
    render(<PeekWindow />);
    const bar = getBar();
    bar.focus();
    expect(bar).toHaveFocus();

    fireEvent.keyDown(bar, { key: 'Enter' });
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(bar, { key: ' ' });
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(bar, { key: 'a' });
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);
  });

  it('鼠标移入整条先播放退出动画，随后触发 expandFromPeek', async () => {
    render(<PeekWindow />);
    const bar = getBar();

    fireEvent.mouseEnter(bar);
    expect(bar).toHaveClass('is-leaving');
    expect(expandFromPeekMock).not.toHaveBeenCalled();
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);
  });

  it('busy 防重入：动画/调用进行中再次点击/移入/键盘不重复调用，结束后可再次展开', async () => {
    const gate = deferred<void>();
    expandFromPeekMock.mockReturnValueOnce(gate.promise);
    render(<PeekWindow />);
    const bar = getBar();

    fireEvent.click(bar);
    fireEvent.mouseEnter(bar);
    fireEvent.keyDown(bar, { key: 'Enter' });
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);

    // expandFromPeek 尚未完成：再次点击仍被 busy 拦截
    fireEvent.click(bar);
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve();
      await gate.promise;
    });
    await flush();

    fireEvent.click(bar);
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);
  });

  it('expandFromPeek 失败仅 console.warn，不崩溃、移除 is-leaving 恢复显示且释放 busy', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expandFromPeekMock.mockRejectedValueOnce(new Error('展开失败'));
    render(<PeekWindow />);
    const bar = getBar();

    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    await flush();

    expect(warnSpy).toHaveBeenCalled();
    expect(warnSpy.mock.calls[0]?.[0]).toContain('展开窗口失败');
    expect(bar).not.toHaveClass('is-leaving');
    expect(screen.getByText('TFT 助手')).toBeInTheDocument();

    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);
  });

  it('展开成功后复位 is-leaving 与 busy，第二次显示仍可点击展开', async () => {
    render(<PeekWindow />);
    const bar = getBar();

    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    await flush();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);
    expect(bar).not.toHaveClass('is-leaving');

    // 窗口重新 show（隐藏复用同一 WebView）：visibilitychange 同样清理类名
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(bar).not.toHaveClass('is-leaving');

    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    await flush();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(2);
  });

  it('visibilitychange 复位 leaving 与 busy 并取消未触发的退出调用；卸载时移除监听', async () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const { unmount } = render(<PeekWindow />);
    const bar = getBar();

    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(bar).not.toHaveClass('is-leaving');

    await advanceExit(500);
    expect(expandFromPeekMock).not.toHaveBeenCalled();

    // busy 已释放，复位后可重新点击触发展开
    fireEvent.click(bar);
    expect(bar).toHaveClass('is-leaving');
    await advanceExit();
    await flush();
    expect(expandFromPeekMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('卸载时清理未触发的退出计时器，不再调用 expandFromPeek', async () => {
    const { unmount } = render(<PeekWindow />);
    fireEvent.click(getBar());
    unmount();
    await advanceExit(500);
    expect(expandFromPeekMock).not.toHaveBeenCalled();
  });
});
