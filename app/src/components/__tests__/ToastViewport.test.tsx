import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToastViewport, type ToastItem } from '../ui/ToastViewport';

describe('ToastViewport', () => {
  it('固定 #toast-root.toast-root，并按 kind 输出类名与 role', () => {
    const toasts: ToastItem[] = [
      { id: 1, text: '普通提示', kind: 'info' },
      { id: 'ok', text: '收藏成功', kind: 'success' },
      { id: 3, text: '对比篮已满', kind: 'warn' },
      { id: 4, text: '加载失败', kind: 'error' },
    ];
    const { container } = render(<ToastViewport toasts={toasts} />);
    const root = container.querySelector('#toast-root');
    expect(root).not.toBeNull();
    expect(root).toHaveClass('toast-root');
    expect(root).toHaveAttribute('aria-live', 'polite');

    const items = Array.from(root?.children ?? []) as HTMLElement[];
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveClass('toast', 'toast-info');
    expect(items[0]).toHaveAttribute('role', 'status');
    expect(items[1]).toHaveClass('toast', 'toast-success');
    expect(items[1]).toHaveAttribute('role', 'status');
    expect(items[2]).toHaveClass('toast', 'toast-warn');
    expect(items[2]).toHaveAttribute('role', 'status');
    expect(items[3]).toHaveClass('toast', 'toast-error');
    expect(items[3]).toHaveAttribute('role', 'alert');
    expect(items[3]).toHaveTextContent('加载失败');
  });

  it('leaving 追加 is-leaving；空列表仅渲染根容器', () => {
    const { rerender, container } = render(
      <ToastViewport toasts={[{ id: 'a', text: '即将消失', kind: 'info', leaving: true }]} />,
    );
    const toast = screen.getByRole('status');
    expect(toast).toHaveClass('toast', 'toast-info', 'is-leaving');

    rerender(<ToastViewport toasts={[]} />);
    expect(container.querySelectorAll('.toast')).toHaveLength(0);
    expect(container.querySelector('#toast-root')).not.toBeNull();
  });
});
