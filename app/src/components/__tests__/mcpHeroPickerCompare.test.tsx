import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpHeroRow } from '../data/McpHeroRow';
import { HeroPicker } from '../data/HeroPicker';
import { CompareBar } from '../data/CompareBar';
import { dataCache } from '../../lib/dataCache';
import { META, makeChampion, makeMcpEntry } from './fixtures';

afterEach(() => {
  dataCache.clearCache();
  document.body.classList.remove('has-compare-bar');
});

function seedChampions() {
  dataCache.setChampions('global', {
    champions: [
      makeChampion({ key: 'CH1', name: '烬', cost: 4, imageUrl: 'https://img.test/jhin.png', unlock: ['条件X'] }),
      makeChampion({ key: 'CH2', name: '阿狸', cost: 2, imageUrl: 'https://img.test/ahri.png', unlock: [] }),
    ],
    meta: META,
    cache: { fromCache: false, cachedAt: null },
  });
}

describe('McpHeroRow', () => {
  it('item 变体：li.item-mcp-row、场次、吃鸡/前四/平均名次与解锁角标', () => {
    seedChampions();
    const entry = makeMcpEntry({ characterId: 'CH1', totalCount: 1234, winRate: 0.12, top4Rate: 0.48, avgPlacement: 4.35 });
    const { container } = render(
      <ol className="item-mcp-list">
        <McpHeroRow entry={entry} index={0} variant="item" />
      </ol>,
    );
    const row = container.querySelector('li.item-mcp-row');
    expect(row).not.toBeNull();
    const rank = row?.querySelector('.item-mcp-rank');
    expect(rank).toHaveTextContent('1');
    expect(rank).toHaveAttribute('title', '按场次排行第 1 名');
    const wrap = row?.querySelector('.item-mcp-avatar-wrap');
    expect(wrap).toHaveAttribute('title', '烬 · 解锁：条件X');
    const img = wrap?.querySelector('img');
    expect(img).toHaveClass('img', 'item-mcp-avatar', 'cost-4');
    expect(img).toHaveAttribute('src', 'https://img.test/jhin.png');
    expect(wrap?.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(row?.querySelector('.item-mcp-name')).toHaveTextContent('烬');
    expect(row?.querySelector('.item-mcp-name')).toHaveAttribute('title', '烬（CH1） · 解锁：条件X');
    expect(row?.querySelector('.item-mcp-count')).toHaveTextContent('1,234 场');
    const stats = Array.from(row?.querySelectorAll('.item-mcp-stat') ?? []);
    expect(stats.map((s) => s.querySelector('.item-mcp-stat-label')?.textContent)).toEqual(['吃鸡率', '前四率', '平均名次']);
    expect(stats.map((s) => s.querySelector('strong')?.textContent)).toEqual(['12.00%', '48.00%', '4.35']);
    expect(stats[0].querySelector('strong')).toHaveClass('item-mcp-stat-value', 'is-win');
    expect(stats[1].querySelector('strong')).toHaveClass('item-mcp-stat-value', 'is-top4');
    expect(stats[2].querySelector('strong')?.className).toBe('item-mcp-stat-value');
  });

  it('rec 变体：div.rec-mcp-row、不显示场次、统计顺序为前四/吃鸡/平均名次', () => {
    seedChampions();
    const entry = makeMcpEntry({ characterId: 'CH2', totalCount: 999, winRate: 0.2, top4Rate: 0.6, avgPlacement: 3.85 });
    const { container } = render(
      <div className="rec-mcp-list">
        <McpHeroRow entry={entry} index={1} variant="rec" />
      </div>,
    );
    const row = container.querySelector('div.rec-mcp-row');
    expect(row).not.toBeNull();
    expect(row?.querySelector('.rec-mcp-rank')).toHaveTextContent('2');
    expect(row?.querySelector('.rec-mcp-rank')).toHaveAttribute('title', '按场次排行第 2 名');
    const wrap = row?.querySelector('.rec-mcp-avatar-wrap');
    expect(wrap).not.toHaveAttribute('title');
    expect(wrap?.querySelector('img')).toHaveClass('img', 'rec-mcp-avatar', 'cost-2');
    expect(wrap?.querySelector('.unlock-badge')).toBeNull();
    expect(row?.querySelector('.rec-mcp-count')).toBeNull();
    expect(row?.querySelector('.rec-mcp-name')).toHaveTextContent('阿狸');
    expect(row?.querySelector('.rec-mcp-name')).toHaveAttribute('title', '阿狸（CH2）');
    const stats = Array.from(row?.querySelectorAll('.rec-mcp-stat') ?? []);
    expect(stats.map((s) => s.querySelector('.rec-mcp-stat-label')?.textContent)).toEqual(['前四率', '吃鸡率', '平均名次']);
    expect(stats.map((s) => s.querySelector('strong')?.textContent)).toEqual(['60.00%', '20.00%', '3.85']);
    expect(stats[0].querySelector('strong')).toHaveClass('rec-mcp-stat-value', 'is-top4');
    expect(stats[1].querySelector('strong')).toHaveClass('rec-mcp-stat-value', 'is-win');
  });

  it('未匹配到英雄：名称回退 characterId，头像占位使用首字', () => {
    const entry = makeMcpEntry({ characterId: 'UNKNOWN', totalCount: 12, winRate: 0.5, top4Rate: 0.75, avgPlacement: 3.2 });
    const { container } = render(<McpHeroRow entry={entry} index={2} variant="item" />);
    expect(container.querySelector('.item-mcp-name')).toHaveTextContent('UNKNOWN');
    expect(container.querySelector('.item-mcp-name')).toHaveAttribute('title', 'UNKNOWN');
    const fallback = container.querySelector('.item-mcp-avatar');
    expect(fallback?.tagName).toBe('SPAN');
    expect(fallback).toHaveClass('img-fallback', 'img', 'item-mcp-avatar');
    expect(fallback).toHaveTextContent('U');
    expect(container.querySelector('.unlock-badge')).toBeNull();
    expect(container.querySelector('.item-mcp-count')).toHaveTextContent('12 场');
  });

  it('优先使用条目自带 name / imageUrl（装备详情 join），费用色与解锁仍来自缓存', () => {
    seedChampions();
    const entry = makeMcpEntry({
      characterId: 'CH1',
      name: '装备页烬',
      imageUrl: 'https://img.test/from-detail.webp',
      totalCount: 100,
    });
    const { container } = render(
      <ol className="item-mcp-list">
        <McpHeroRow entry={entry} index={0} variant="item" />
      </ol>,
    );
    expect(container.querySelector('.item-mcp-name')).toHaveTextContent('装备页烬');
    expect(container.querySelector('.item-mcp-name')).toHaveAttribute('title', '装备页烬（CH1） · 解锁：条件X');
    const img = container.querySelector('.item-mcp-avatar');
    expect(img).toHaveAttribute('src', 'https://img.test/from-detail.webp');
    expect(img).toHaveClass('cost-4');
    expect(container.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(container.querySelector('.item-mcp-avatar-wrap')).toHaveAttribute('title', '装备页烬 · 解锁：条件X');
  });

  it('缓存未命中时仍显示条目自带 name / imageUrl（无费用色）', () => {
    const entry = makeMcpEntry({
      characterId: 'DA_Jhin19',
      name: '烬',
      imageUrl: 'https://img.test/jhin.webp',
    });
    const { container } = render(<McpHeroRow entry={entry} index={1} variant="rec" />);
    expect(container.querySelector('.rec-mcp-name')).toHaveTextContent('烬');
    expect(container.querySelector('.rec-mcp-name')).toHaveAttribute('title', '烬（DA_Jhin19）');
    const img = container.querySelector('.rec-mcp-avatar');
    expect(img).toHaveAttribute('src', 'https://img.test/jhin.webp');
    expect(img).not.toHaveClass('cost-4');
    expect(container.querySelector('.unlock-badge')).toBeNull();
  });
});

const pickHeroes = [
  makeChampion({
    key: 'CH1',
    name: '阿狸',
    cost: 3,
    imageUrl: 'https://img.test/ahri.png',
    unlock: ['条件A'],
    traits: [
      { key: 'T1', name: '法师' },
      { key: 'T2', name: '狐狸' },
    ],
  }),
  makeChampion({
    key: 'CH2',
    name: '劫',
    cost: 2,
    imageUrl: 'https://img.test/zed.png',
    unlock: [],
    traits: [{ key: 'T3', name: '刺客' }],
  }),
];

function PickerHarness({ onPick }: { onPick: (key: string) => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>(['CH1']);
  return (
    <HeroPicker
      heroes={pickHeroes}
      query={query}
      onQueryChange={setQuery}
      inputId="rec-hero-search"
      placeholder="搜索英雄名或羁绊…"
      ariaLabel="搜索英雄"
      selectedKeys={selected}
      onPick={(key) => {
        onPick(key);
        setSelected((prev) => (prev.includes(key) ? prev : [...prev, key]));
      }}
    />
  );
}

describe('HeroPicker', () => {
  it('SearchBox + .rec-picker-list 网格：头像费用色、解锁角标、选中 ✓、title 含羁绊/解锁', () => {
    const onPick = vi.fn();
    const { container } = render(<PickerHarness onPick={onPick} />);
    const input = screen.getByRole('searchbox', { name: '搜索英雄' });
    expect(input).toHaveAttribute('id', 'rec-hero-search');

    const grid = container.querySelector('.rec-picker-list');
    expect(grid).not.toBeNull();
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('.rec-hero-pick'));
    expect(buttons).toHaveLength(2);

    const first = buttons[0];
    expect(first).toHaveClass('rec-hero-pick', 'is-selected', 'is-unlock');
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(first).toHaveAttribute('title', '阿狸 · 法师 · 狐狸 · 解锁：条件A');
    const avatar = first.querySelector('.rec-hero-pick-avatar');
    expect(avatar).toHaveAttribute('title', '解锁条件：条件A');
    expect(avatar?.querySelector('img')).toHaveClass('img', 'rec-hero-pick-img', 'cost-3');
    expect(avatar?.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(first.querySelector('.rec-hero-pick-name')).toHaveTextContent('阿狸');
    expect(first.querySelector('.rec-hero-pick-check')).toHaveTextContent('✓');

    const second = buttons[1];
    expect(second).toHaveClass('rec-hero-pick');
    expect(second).not.toHaveClass('is-selected');
    expect(second).not.toHaveClass('is-unlock');
    expect(second).toHaveAttribute('aria-pressed', 'false');
    expect(second).toHaveAttribute('title', '劫 · 刺客');
    expect(second.querySelector('.rec-hero-pick-avatar')).not.toHaveAttribute('title');
    expect(second.querySelector('.rec-hero-pick-img')).toHaveClass('img', 'rec-hero-pick-img', 'cost-2');
    expect(second.querySelector('.unlock-badge')).toBeNull();
    expect(second.querySelector('.rec-hero-pick-check')).toBeNull();

    fireEvent.click(second);
    expect(onPick).toHaveBeenCalledWith('CH2');
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(second.querySelector('.rec-hero-pick-check')).not.toBeNull();
  });

  it('搜索按英雄名/羁绊过滤，无结果提示，清空后恢复并聚焦输入框', () => {
    const onPick = vi.fn();
    const { container } = render(<PickerHarness onPick={onPick} />);
    const input = screen.getByRole('searchbox', { name: '搜索英雄' });

    fireEvent.change(input, { target: { value: '法' } });
    let buttons = container.querySelectorAll('.rec-hero-pick');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent('阿狸');

    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(container.querySelectorAll('.rec-hero-pick')).toHaveLength(0);
    expect(container.querySelector('.rec-picker-empty')).toHaveTextContent('没有匹配的英雄，试试其他关键词。');

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    buttons = container.querySelectorAll('.rec-hero-pick');
    expect(buttons).toHaveLength(2);
    expect(screen.queryByRole('button', { name: '清空搜索' })).toBeNull();
    expect(container.querySelector('.rec-picker-empty')).toBeNull();
  });
});

describe('CompareBar', () => {
  it('createPortal 到 document.body，显示计数与按钮并同步 body.has-compare-bar', () => {
    const onClear = vi.fn();
    const onGo = vi.fn();
    const { container, rerender } = render(
      <CompareBar count={2} max={3} visible onClear={onClear} onGo={onGo} />,
    );
    expect(container.querySelector('.compare-bar')).toBeNull();
    const bar = document.querySelector<HTMLElement>('body > .compare-bar');
    expect(bar).not.toBeNull();
    expect(bar).toHaveAttribute('role', 'region');
    expect(bar).toHaveAttribute('aria-label', '对比篮');
    expect(bar).not.toHaveAttribute('hidden');
    expect(bar?.querySelector('.compare-bar-dot')).not.toBeNull();
    expect(bar?.querySelector('.compare-bar-info')?.textContent).toBe('对比篮已选 2 / 3');
    expect(bar?.querySelector('.compare-bar-info strong')).toHaveTextContent('2');
    expect(document.body).toHaveClass('has-compare-bar');

    const clear = within(bar as HTMLElement).getByRole('button', { name: '清空' });
    expect(clear).toHaveClass('btn', 'btn-ghost', 'btn-xs');
    const go = within(bar as HTMLElement).getByRole('button', { name: '去对比 →' });
    expect(go).toHaveClass('btn', 'btn-primary', 'btn-xs');
    fireEvent.click(clear);
    fireEvent.click(go);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onGo).toHaveBeenCalledTimes(1);

    rerender(<CompareBar count={2} max={3} visible={false} onClear={onClear} onGo={onGo} />);
    expect(bar).toHaveAttribute('hidden');
    expect(document.body).not.toHaveClass('has-compare-bar');

    rerender(<CompareBar count={0} max={3} visible onClear={onClear} onGo={onGo} />);
    expect(bar).toHaveAttribute('hidden');
    expect(document.body).not.toHaveClass('has-compare-bar');

    rerender(<CompareBar count={1} max={3} visible onClear={onClear} onGo={onGo} />);
    expect(bar).not.toHaveAttribute('hidden');
    expect(bar?.querySelector('.compare-bar-info')?.textContent).toBe('对比篮已选 1 / 3');
    expect(document.body).toHaveClass('has-compare-bar');
  });

  it('卸载后移除 portal 与 body 类', () => {
    const { unmount } = render(<CompareBar count={3} visible onClear={() => undefined} onGo={() => undefined} />);
    expect(document.querySelector('.compare-bar')).not.toBeNull();
    expect(document.body).toHaveClass('has-compare-bar');
    unmount();
    expect(document.querySelector('.compare-bar')).toBeNull();
    expect(document.body).not.toHaveClass('has-compare-bar');
  });
});
