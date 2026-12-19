import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StateBlock } from '../ui/StateBlock';

describe('StateBlock', () => {
  it('loading：spinner + 文案 + 可选骨架卡', () => {
    const { container, rerender } = render(<StateBlock kind="loading" />);
    expect(container.querySelector('.loading-state .spinner')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('加载中…');
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(0);

    rerender(<StateBlock kind="loading" loadingText="正在加载阵容数据…" skeletonCount={3} className="extra" />);
    expect(screen.getByRole('status')).toHaveTextContent('正在加载阵容数据…');
    expect(screen.getByRole('status')).toHaveClass('loading-state', 'extra');
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(3);
    expect(container.querySelectorAll('.skeleton-card .skeleton-line')).toHaveLength(9);
    expect(container.querySelectorAll('.skeleton-card .skeleton-block')).toHaveLength(3);
  });

  it('error：state-box.state-error + 重试按钮（primary sm）回调', () => {
    const onAction = vi.fn();
    render(
      <StateBlock
        kind="error"
        inline
        title="加载阵容失败"
        description="网络异常"
        onAction={onAction}
        className="extra"
      />,
    );
    const box = screen.getByRole('alert');
    expect(box).toHaveClass('state-box', 'state-error', 'state-inline', 'extra');
    expect(screen.getByText('加载阵容失败')).toHaveClass('state-title');
    expect(screen.getByText('网络异常')).toHaveClass('state-desc');
    const retry = screen.getByRole('button', { name: '重试' });
    expect(retry).toHaveClass('btn', 'btn-primary', 'btn-sm');
    fireEvent.click(retry);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('error 缺省标题与自定义 actionLabel；无 onAction 时不渲染按钮', () => {
    const { rerender } = render(<StateBlock kind="error" />);
    expect(screen.getByText('加载失败')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();

    rerender(<StateBlock kind="empty" title="暂无阵容数据" description="换个筛选条件" actionLabel="重新加载" onAction={() => undefined} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('暂无阵容数据')).toBeInTheDocument();
    expect(screen.getByText('换个筛选条件')).toHaveClass('state-desc');
    expect(screen.getByRole('button', { name: '重新加载' })).toHaveClass('btn', 'btn-primary', 'btn-sm');
  });

  it('empty 缺省标题与按钮文案，inline 追加 state-inline', () => {
    render(<StateBlock kind="empty" inline onAction={() => undefined} />);
    const box = document.querySelector('.state-box');
    expect(box).toHaveClass('state-box', 'state-empty', 'state-inline');
    expect(screen.getByText('暂无数据')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新加载' })).toBeInTheDocument();
  });
});
