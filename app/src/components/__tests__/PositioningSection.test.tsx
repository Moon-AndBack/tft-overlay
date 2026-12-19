import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BOARD_FALLBACK_NO_SAMPLES } from '../../lib/board';
import { PositioningSection } from '../data/PositioningSection';
import { makeComp, makePositioning, makeUnit } from './fixtures';

const comp = makeComp({
  units: [
    makeUnit({ key: 'A', name: '甲', cost: 2, star: 2 }),
    makeUnit({ key: 'B', name: '乙', cost: 4, star: 1 }),
  ],
  flexUnits: [],
});

describe('PositioningSection 状态与降级', () => {
  it('加载中：spinner + 文案 + 默认列行 meta', () => {
    const { container } = render(<PositioningSection comp={comp} positioning={null} loading error={null} />);
    const section = container.querySelector('.positioning-section');
    expect(section).toHaveClass('detail-section', 'card-soft', 'positioning-section');
    expect(screen.getByRole('heading', { level: 3, name: '站位参考' })).toBeInTheDocument();
    expect(container.querySelector('.section-meta')).toHaveTextContent('7 列 × 4 行');
    expect(container.querySelector('.board-loading .spinner')).not.toBeNull();
    expect(screen.getByText('正在加载站位信息…')).toBeInTheDocument();
    expect(container.querySelector('.board')).toBeNull();
  });

  it('错误：显示错误文案与重试按钮（btn-ghost btn-sm），点击触发 onRetry', () => {
    const onRetry = vi.fn();
    const { container } = render(
      <PositioningSection comp={comp} positioning={undefined} loading={false} error="网络超时" onRetry={onRetry} />,
    );
    const box = container.querySelector('.board-fallback.board-error');
    expect(box).not.toBeNull();
    expect(screen.getByText('站位信息加载失败：网络超时')).toHaveClass('board-fallback-text');
    const retry = screen.getByRole('button', { name: '重试' });
    expect(retry).toHaveClass('btn', 'btn-ghost', 'btn-sm');
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.board')).toBeNull();
  });

  it('未提供 onRetry 时错误态不渲染重试按钮', () => {
    render(<PositioningSection comp={comp} positioning={null} loading={false} error="请求失败" />);
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull();
  });

  it('无 positioning 且非 loading/error：显示暂无站位数据', () => {
    const { container } = render(<PositioningSection comp={comp} positioning={null} loading={false} error={null} />);
    expect(container.querySelector('.board-fallback-text')).toHaveTextContent('暂无站位数据');
    expect(container.querySelector('.board')).toBeNull();
  });

  it('positioning.available=false 或 units 为空：无可用样本降级', () => {
    const { container, rerender } = render(
      <PositioningSection comp={comp} positioning={makePositioning({ available: false, units: [] })} loading={false} />,
    );
    expect(container.querySelector('.board-fallback-text')).toHaveTextContent(BOARD_FALLBACK_NO_SAMPLES);
    expect(container.querySelector('.board')).toBeNull();

    rerender(<PositioningSection comp={comp} positioning={makePositioning({ available: true, units: [] })} />);
    expect(container.querySelector('.board-fallback-text')).toHaveTextContent(BOARD_FALLBACK_NO_SAMPLES);
  });

  it('样本全部越界/重复：降级并追加忽略数量', () => {
    const pos = makePositioning({
      units: [
        { championKey: 'A', name: '甲', cell: 28, concentration: 0.5, sampleN: 10, cost: 2, unlock: [] },
        { championKey: 'A', name: '甲', cell: 29, concentration: 0.5, sampleN: 10, cost: 2, unlock: [] },
        { championKey: 'A', name: '甲', cell: 1.5, concentration: 0.5, sampleN: 10, cost: 2, unlock: [] },
        { championKey: 'A', name: '甲', cell: -1, concentration: 0.5, sampleN: 10, cost: 2, unlock: [] },
      ],
    });
    const { container } = render(<PositioningSection comp={comp} positioning={pos} />);
    expect(container.querySelector('.board-fallback-text')).toHaveTextContent('（已忽略 4 条越界或重复的站位数据）');
    expect(container.querySelector('.board')).toBeNull();
  });
});

describe('PositioningSection 正常渲染', () => {
  it('渲染棋盘与全部备注（顺序、金框、解锁、忽略警告）', () => {
    const pos = makePositioning({
      units: [
        { championKey: 'A', name: '甲', cell: 0, concentration: 0.5, sampleN: 10, cost: 2, unlock: ['条件1'] },
        { championKey: 'B', name: '乙', cell: 1, concentration: 0.6, sampleN: 10, cost: 4, unlock: [] },
        { championKey: 'B', name: '乙', cell: 0, concentration: 0.6, sampleN: 10, cost: 4, unlock: [] },
      ],
    });
    const { container } = render(<PositioningSection comp={comp} positioning={pos} />);
    expect(container.querySelector('.board')).not.toBeNull();
    expect(container.querySelectorAll('.board-cell.is-occupied')).toHaveLength(2);
    const notes = Array.from(container.querySelectorAll('.board-notes span')).map((el) => el.textContent);
    expect(notes).toEqual([
      '前排在上 · 后排在下',
      '金框 = 核心棋子',
      '「解」= 需解锁（悬停查看条件）',
      '已忽略 1 条越界或重复的站位数据',
    ]);
    expect(container.querySelector('.board-notes .text-warn')).toHaveTextContent('已忽略 1 条越界或重复的站位数据');
  });

  it('back_to_front：翻转显示行序、第 2/4 显示行偏移并提示顺序', () => {
    const pos = makePositioning({
      displayRowOrder: 'back_to_front',
      available: true,
      units: [
        { championKey: 'A', name: '甲', cell: 0, concentration: 0.5, sampleN: 10, cost: 2, unlock: [] },
        { championKey: 'B', name: '乙', cell: 27, concentration: 0.6, sampleN: 10, cost: 4, unlock: [] },
      ],
    });
    const { container } = render(<PositioningSection comp={comp} positioning={pos} />);
    const rows = Array.from(container.querySelectorAll<HTMLElement>('.board-row'));
    expect(rows.map((row) => row.querySelector('.board-row-label')?.textContent)).toEqual(['后排', '中排', '中排', '前排']);
    expect(rows[0].querySelector('.board-row-label')).toHaveClass('is-back');
    expect(rows[3].querySelector('.board-row-label')).toHaveClass('is-front');
    expect(rows[1]).toHaveClass('is-offset');
    expect(rows[3]).toHaveClass('is-offset');
    expect(rows[0]).not.toHaveClass('is-offset');
    expect(rows[0].querySelectorAll('.board-cell')[6]).toHaveClass('is-occupied', 'cost-4');
    expect(rows[3].querySelectorAll('.board-cell')[0]).toHaveClass('is-occupied', 'cost-2');
    const notes = Array.from(container.querySelectorAll('.board-notes span')).map((el) => el.textContent);
    expect(notes[0]).toBe('后排在上 · 前排在下');
    expect(notes).toHaveLength(2);
  });
});
