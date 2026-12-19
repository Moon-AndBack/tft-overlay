import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalTooltip, TOOLTIP_HOVER_DELAY_MS } from '../GlobalTooltip';

function Harness({ title = '提示内容' }: { title?: string }) {
  return (
    <div>
      <button type="button" title={title}>
        目标
      </button>
      <span data-tooltip={'第一行\n第二行'}>已有提示</span>
      <span title="">空标题</span>
      <GlobalTooltip />
    </div>
  );
}

function tipEl(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.app-tooltip');
  if (!el) throw new Error('未找到 .app-tooltip');
  return el;
}

describe('GlobalTooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('悬停吸收 title 到 data-tooltip 并移除 title；约 200ms 后显示 .is-visible；浮层挂在 body', () => {
    render(<Harness />);
    const btn = screen.getByRole('button', { name: '目标' });
    expect(btn).toHaveAttribute('title', '提示内容');

    fireEvent.pointerOver(btn);
    expect(btn).toHaveAttribute('data-tooltip', '提示内容');
    expect(btn).not.toHaveAttribute('title');
    expect(tipEl()).not.toHaveClass('is-visible');
    expect(tipEl()).toHaveAttribute('role', 'tooltip');
    expect(tipEl().parentElement).toBe(document.body);
    expect(tipEl()).toHaveAttribute('aria-hidden', 'true');

    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS - 1);
    });
    expect(tipEl()).not.toHaveClass('is-visible');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(tipEl()).toHaveClass('app-tooltip', 'is-visible');
    expect(tipEl().textContent).toBe('提示内容');
    expect(tipEl()).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('tooltip')).toBe(tipEl());
    expect(document.getElementById('app-tooltip')).toBe(tipEl());
  });

  it('data-tooltip 元素直接可用，\\n 多行文本原样保留（textContent + pre-line）', () => {
    render(<Harness />);
    fireEvent.pointerOver(screen.getByText('已有提示'));
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS);
    });
    expect(tipEl()).toHaveClass('is-visible');
    expect(tipEl().textContent).toBe('第一行\n第二行');
  });

  it('空 title 不吸收、不显示浮层', () => {
    render(<Harness />);
    const empty = screen.getByText('空标题');
    fireEvent.pointerOver(empty);
    expect(empty).toHaveAttribute('title', '');
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS + 50);
    });
    expect(tipEl()).not.toHaveClass('is-visible');
  });

  it('移出立即隐藏并取消未触发的计时；切换元素重置 200ms 计时', () => {
    render(<Harness />);
    const btn = screen.getByRole('button', { name: '目标' });
    const other = screen.getByText('已有提示');

    fireEvent.pointerOver(btn);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS - 20);
    });
    fireEvent.pointerOut(btn);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS * 2);
    });
    expect(tipEl()).not.toHaveClass('is-visible');

    // 显示后移出立即隐藏
    fireEvent.pointerOver(btn);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS);
    });
    expect(tipEl()).toHaveClass('is-visible');
    fireEvent.pointerOut(btn);
    expect(tipEl()).not.toHaveClass('is-visible');

    // A 计时中直接进入 B：A 的计时被取消，B 重新计满 200ms
    fireEvent.pointerOver(btn);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    fireEvent.pointerOver(other);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(tipEl()).not.toHaveClass('is-visible');
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(tipEl()).toHaveClass('is-visible');
    expect(tipEl().textContent).toBe('第一行\n第二行');
  });

  it('scroll（捕获）/ resize / pointerdown 立即隐藏', () => {
    render(<Harness />);
    const btn = screen.getByRole('button', { name: '目标' });
    const show = (): void => {
      fireEvent.pointerOver(btn);
      act(() => {
        vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS);
      });
      expect(tipEl()).toHaveClass('is-visible');
    };

    show();
    fireEvent.scroll(document);
    expect(tipEl()).not.toHaveClass('is-visible');

    show();
    fireEvent.resize(window);
    expect(tipEl()).not.toHaveClass('is-visible');

    show();
    fireEvent.pointerDown(document.body);
    expect(tipEl()).not.toHaveClass('is-visible');
  });

  it('React 重渲染 title 更新后再次悬停覆盖 data-tooltip 并更新浮层文本', () => {
    const { rerender } = render(<Harness title="旧提示" />);
    const btn = screen.getByRole('button', { name: '目标' });
    fireEvent.pointerOver(btn);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS);
    });
    expect(tipEl().textContent).toBe('旧提示');

    rerender(<Harness title="新提示" />);
    expect(btn).toHaveAttribute('title', '新提示');
    fireEvent.pointerOver(btn);
    expect(btn).not.toHaveAttribute('title');
    expect(btn).toHaveAttribute('data-tooltip', '新提示');
    expect(tipEl()).toHaveClass('is-visible');
    expect(tipEl().textContent).toBe('新提示');
  });

  it('focusin 立即显示、focusout 隐藏；pointerdown 引发的 focusin 不弹', () => {
    render(<Harness />);
    const btn = screen.getByRole('button', { name: '目标' });
    fireEvent.focusIn(btn);
    expect(tipEl()).toHaveClass('is-visible');
    expect(tipEl().textContent).toBe('提示内容');
    expect(btn).not.toHaveAttribute('title');

    fireEvent.focusOut(btn);
    expect(tipEl()).not.toHaveClass('is-visible');

    fireEvent.pointerDown(btn);
    fireEvent.focusIn(btn);
    expect(tipEl()).not.toHaveClass('is-visible');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    fireEvent.focusOut(btn);
    fireEvent.focusIn(btn);
    expect(tipEl()).toHaveClass('is-visible');
  });

  it('卸载后移除全部监听并清理计时器，不再吸收 title 或显示浮层', () => {
    const { unmount } = render(<Harness />);
    const btn = screen.getByRole('button', { name: '目标' });
    fireEvent.pointerOver(btn);
    unmount();
    expect(document.querySelector('.app-tooltip')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS + 100);
    });
    expect(document.querySelector('.app-tooltip')).toBeNull();

    const orphan = document.createElement('button');
    orphan.type = 'button';
    orphan.title = '卸载后不吸收';
    orphan.textContent = '孤儿';
    document.body.appendChild(orphan);
    try {
      fireEvent.pointerOver(orphan);
      expect(orphan).toHaveAttribute('title', '卸载后不吸收');
      expect(orphan).not.toHaveAttribute('data-tooltip');
      fireEvent.focusIn(orphan);
      act(() => {
        vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS + 100);
      });
      expect(document.querySelector('.app-tooltip')).toBeNull();
    } finally {
      orphan.remove();
    }
  });

  it('SVG <title> 与浮层自身不被当作触发元素', () => {
    const { container } = render(
      <div>
        <svg>
          <title>SVG 标题</title>
          <rect width="10" height="10" />
        </svg>
        <GlobalTooltip />
      </div>,
    );
    const svgTitle = container.querySelector('svg title');
    expect(svgTitle).not.toBeNull();
    if (svgTitle) fireEvent.pointerOver(svgTitle);
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS + 50);
    });
    expect(tipEl()).not.toHaveClass('is-visible');
    fireEvent.pointerOver(tipEl());
    act(() => {
      vi.advanceTimersByTime(TOOLTIP_HOVER_DELAY_MS + 50);
    });
    expect(tipEl()).not.toHaveClass('is-visible');
  });
});
