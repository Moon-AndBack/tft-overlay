import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Segmented } from '../ui/Segmented';

const ITEMS = [
  { key: 'craft', label: '散件合成', title: '合成推荐', count: 3 },
  { key: 'match', label: '阵容匹配', title: '按已有英雄匹配阵容' },
  { key: 'saved', label: '收藏', count: 0 },
];

describe('Segmented', () => {
  it('渲染 tablist / tab / aria-selected / segment-count / is-active', () => {
    render(<Segmented items={ITEMS} value="craft" onChange={() => undefined} ariaLabel="推荐模式" />);
    const tablist = screen.getByRole('tablist', { name: '推荐模式' });
    expect(tablist).toHaveClass('segmented');
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveClass('segment', 'is-active');
    expect(tabs[0]).toHaveAttribute('title', '合成推荐');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).not.toHaveClass('is-active');
    expect(tabs[0].querySelector('.segment-count')?.textContent).toBe('3');
    expect(tabs[1].querySelector('.segment-count')).toBeNull();
    expect(tabs[2].querySelector('.segment-count')?.textContent).toBe('0');
  });

  it('点击其他 tab 触发 onChange(key)，受控切换后选中态跟随', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Segmented items={ITEMS} value="craft" onChange={onChange} ariaLabel="推荐模式" className="rec-tabs" />,
    );
    expect(screen.getByRole('tablist')).toHaveClass('segmented', 'rec-tabs');
    fireEvent.click(screen.getByRole('tab', { name: /阵容匹配/ }));
    expect(onChange).toHaveBeenCalledWith('match');

    rerender(<Segmented items={ITEMS} value="match" onChange={onChange} ariaLabel="推荐模式" className="rec-tabs" />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveClass('is-active');
  });
});
