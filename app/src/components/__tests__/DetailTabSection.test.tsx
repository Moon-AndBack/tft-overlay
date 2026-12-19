import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DetailTabSection } from '../data/DetailTabSection';

function StatefulPanel() {
  const [text, setText] = useState('');
  const [clicks, setClicks] = useState(0);
  return (
    <div>
      <input aria-label="面板输入" value={text} onChange={(event) => setText(event.target.value)} />
      <button type="button" onClick={() => setClicks((n) => n + 1)}>
        计数 {clicks}
      </button>
    </div>
  );
}

function renderTabs(defaultKey?: string) {
  return render(
    <DetailTabSection
      ariaLabel="详情标签"
      defaultKey={defaultKey}
      items={[
        { key: 'builds', label: '出装排行', content: <StatefulPanel /> },
        { key: 'fit', label: '适配阵容', content: <div>适配内容</div> },
      ]}
    />,
  );
}

describe('DetailTabSection', () => {
  it('渲染 tablist/tab/tabpanel 与 aria 关联；默认首项，非活动面板 hidden', () => {
    const { container } = renderTabs();
    const tablist = screen.getByRole('tablist', { name: '详情标签' });
    expect(tablist).toHaveClass('segmented', 'detail-tab-list');
    const rankTab = screen.getByRole('tab', { name: '出装排行' });
    const fitTab = screen.getByRole('tab', { name: '适配阵容' });
    expect(rankTab).toHaveAttribute('aria-selected', 'true');
    expect(rankTab).toHaveClass('segment', 'detail-tab-btn', 'is-active');
    expect(fitTab).toHaveAttribute('aria-selected', 'false');
    expect(fitTab).not.toHaveClass('is-active');

    const panels = Array.from(container.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
    expect(panels).toHaveLength(2);
    expect(panels.map((panel) => panel.dataset.detailPanel)).toEqual(['builds', 'fit']);
    expect(rankTab).toHaveAttribute('aria-controls', panels[0].id);
    expect(panels[0]).toHaveAttribute('aria-labelledby', rankTab.id);
    expect(fitTab).toHaveAttribute('aria-controls', panels[1].id);
    expect(panels[1]).toHaveAttribute('aria-labelledby', fitTab.id);
    expect(panels[0]).not.toHaveAttribute('hidden');
    expect(panels[1]).toHaveAttribute('hidden');
    expect(screen.getByRole('tabpanel', { name: '出装排行' })).toHaveClass('detail-tab-panel');
    expect(screen.queryByRole('tabpanel', { name: '适配阵容' })).toBeNull();
  });

  it('点击/方向键切 tab 只切换 hidden，切回保留面板内部状态；defaultKey 非法回退首项', () => {
    const { container } = renderTabs('unknown');
    const rankTab = screen.getByRole('tab', { name: '出装排行' });
    const fitTab = screen.getByRole('tab', { name: '适配阵容' });
    const panels = Array.from(container.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
    expect(rankTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.change(screen.getByRole('textbox', { name: '面板输入' }), { target: { value: '保留' } });
    fireEvent.click(screen.getByRole('button', { name: '计数 0' }));
    expect(screen.getByRole('button', { name: '计数 1' })).toBeInTheDocument();

    fireEvent.click(fitTab);
    expect(fitTab).toHaveAttribute('aria-selected', 'true');
    expect(rankTab).toHaveAttribute('aria-selected', 'false');
    expect(panels[0]).toHaveAttribute('hidden');
    expect(panels[1]).not.toHaveAttribute('hidden');
    expect(screen.getByText('适配内容')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: '面板输入' })).toBeNull();

    fireEvent.keyDown(fitTab, { key: 'ArrowLeft' });
    expect(rankTab).toHaveAttribute('aria-selected', 'true');
    expect(rankTab).toHaveFocus();
    expect(panels[0]).not.toHaveAttribute('hidden');
    expect(panels[1]).toHaveAttribute('hidden');
    expect(screen.getByRole('textbox', { name: '面板输入' })).toHaveValue('保留');
    expect(screen.getByRole('button', { name: '计数 1' })).toBeInTheDocument();

    fireEvent.keyDown(rankTab, { key: 'End' });
    expect(fitTab).toHaveAttribute('aria-selected', 'true');
    expect(fitTab).toHaveFocus();
    fireEvent.keyDown(fitTab, { key: 'Home' });
    expect(rankTab).toHaveAttribute('aria-selected', 'true');
  });
});
