import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comp } from '../../types';
import { CompCard } from '../data/CompCard';
import { makeComp, makeTrait, makeUnit } from './fixtures';

function makeCardComp() {
  const units = Array.from({ length: 10 }, (_, index) =>
    makeUnit({
      key: `U${index}`,
      name: `英雄${index + 1}`,
      cost: (index % 5) + 1,
      isCore: index === 0,
      unlock: index === 1 ? ['条件甲'] : [],
    }),
  );
  return makeComp({
    name: '测试阵容',
    tier: 'S',
    rank: 3,
    cost: 24,
    level: 9,
    isReroll: false,
    units,
    traits: [makeTrait({ key: 'T1', name: '羁绊一' }), makeTrait({ key: 'T2', name: '羁绊二', style: 'silver', count: 2 })],
  });
}

let onOpen: (comp: Comp) => void;
let onToggleFavorite: (comp: Comp) => void;
let onToggleCompare: (comp: Comp) => void;

beforeEach(() => {
  onOpen = vi.fn<(comp: Comp) => void>();
  onToggleFavorite = vi.fn<(comp: Comp) => void>();
  onToggleCompare = vi.fn<(comp: Comp) => void>();
});

function renderCard(comp = makeCardComp(), extra: Partial<Parameters<typeof CompCard>[0]> = {}) {
  return render(
    <CompCard
      comp={comp}
      isFavorite={false}
      favoriteBusy={false}
      inCompare={false}
      onOpen={onOpen}
      onToggleFavorite={onToggleFavorite}
      onToggleCompare={onToggleCompare}
      {...extra}
    />,
  );
}

describe('CompCard 结构与展示', () => {
  it('渲染 Tier 边/徽章、名称、标签、统计、单位条与羁绊', () => {
    const comp = makeCardComp();
    const { container } = renderCard(comp);
    const card = screen.getByRole('button', { name: '测试阵容，点击查看详情' });
    expect(card.tagName).toBe('ARTICLE');
    expect(card).toHaveClass('comp-card', 'tier-edge-S');
    expect(card).toHaveAttribute('tabindex', '0');
    expect(card).toHaveAttribute('data-comp-id', comp.id);

    expect(card.querySelector('.tier-badge')).toHaveClass('tier-badge', 'tier-badge-md', 'tier-s');
    expect(card.querySelector('.tier-badge')).toHaveTextContent('S');
    expect(screen.getByRole('heading', { level: 3, name: '测试阵容' })).toHaveClass('comp-name');

    const tags = Array.from(card.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent);
    expect(tags).toEqual(['费用 24', '等级 9', '运营', '#3']);

    const tiles = Array.from(card.querySelectorAll('.stat-grid.stat-grid-card .stat-tile'));
    expect(tiles).toHaveLength(5);
    expect(tiles.map((tile) => tile.querySelector('.stat-label')?.textContent)).toEqual([
      '平均名次',
      '前四率',
      '吃鸡率',
      '选取率',
      '场次',
    ]);
    expect(tiles.map((tile) => tile.querySelector('.stat-value')?.textContent)).toEqual([
      '4.12',
      '52.00%',
      '15.00%',
      '8.00%',
      '1,234',
    ]);

    expect(card.querySelectorAll('.unit-strip .unit-avatar')).toHaveLength(8);
    expect(card.querySelector('.unit-more')).toHaveTextContent('+2');
    expect(card.querySelector('.unit-more')).toHaveAttribute('title', '还有 2 个英雄未显示');
    expect(card.querySelector('.unit-strip-count')).toHaveTextContent('10 个英雄');
    expect(card.querySelectorAll('.comp-card-traits .trait-chip')).toHaveLength(2);
    expect(container.querySelector('.comp-card')).toBe(card);
  });

  it('isReroll=true / level=null 时显示重抽与等级 —；无单位/羁绊时省略对应区块', () => {
    const comp = makeComp({ isReroll: true, level: null, rank: 0, units: [], traits: [] });
    const { container } = renderCard(comp);
    const tags = Array.from(container.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent);
    expect(tags).toEqual(['费用 24', '等级 —', '重抽']);
    expect(container.querySelector('.comp-tags .tag-reroll')).toHaveAttribute('title', '赌狗 / 重抽阵容');
    expect(container.querySelector('.unit-strip')).toBeNull();
    expect(container.querySelector('.comp-card-traits')).toBeNull();
    expect(container.querySelector('.comp-card')).toHaveClass('tier-edge-S');
  });

  it('未分级 tier 回退 tier-edge-none 与 tier-none 徽章', () => {
    const { container } = renderCard(makeComp({ tier: '未知' }));
    expect(container.querySelector('.comp-card')).toHaveClass('tier-edge-none');
    const badge = container.querySelector('.tier-badge');
    expect(badge).toHaveClass('tier-none');
    expect(badge).toHaveTextContent('—');
  });

  it('需求徽章：标题区渲染英雄强化/必备纹章（图标 + 中文文案 + title），无徽章或旧快照缺失不渲染占位', () => {
    const comp = makeCardComp();
    comp.requirementBadges = [
      {
        type: 'augment',
        key: 'DA_Sett19_HeroAugment',
        name: '爆梗重拳',
        imageUrl: 'https://img.test/aug.png',
        description: '获得1个【瑟提】。',
      },
      {
        type: 'emblem',
        key: 'DA_Oceansong19_Emblem',
        name: '海之歌纹章',
        imageUrl: 'https://img.test/emblem.svg',
        description: '携带者获得【海之歌】羁绊。',
      },
    ];
    const { container } = renderCard(comp);
    const wrap = container.querySelector('.comp-card-title .req-badges');
    expect(wrap).not.toBeNull();
    const els = Array.from(wrap?.querySelectorAll('.req-badge') ?? []);
    expect(els).toHaveLength(2);
    expect(els[0]).toHaveClass('req-badge', 'is-augment');
    expect(els[0]).toHaveAttribute('title', '获得1个【瑟提】。');
    expect(els[0].querySelector('.req-badge-text')).toHaveTextContent('英雄强化 · 爆梗重拳');
    expect(els[0].querySelector('img.req-badge-icon')).toHaveAttribute('src', 'https://img.test/aug.png');
    expect(els[1]).toHaveClass('req-badge', 'is-emblem');
    expect(els[1]).toHaveAttribute('title', '携带者获得【海之歌】羁绊。');
    expect(els[1].querySelector('.req-badge-text')).toHaveTextContent('必备：海之歌纹章');
    expect(els[1].querySelector('img.req-badge-icon')).toHaveAttribute('src', 'https://img.test/emblem.svg');
    // 原有标签选择器与徽章互不影响
    expect(Array.from(container.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent)).toEqual([
      '费用 24',
      '等级 9',
      '运营',
      '#3',
    ]);

    const { container: plain } = renderCard(makeCardComp());
    expect(plain.querySelector('.req-badges')).toBeNull();

    const legacy = makeCardComp();
    delete (legacy as { requirementBadges?: unknown }).requirementBadges;
    const { container: legacyView } = renderCard(legacy);
    expect(legacyView.querySelector('.req-badges')).toBeNull();
  });
});

describe('CompCard 交互', () => {
  it('点击整卡触发 onOpen(comp)', () => {
    const comp = makeCardComp();
    renderCard(comp);
    fireEvent.click(screen.getByRole('button', { name: '测试阵容，点击查看详情' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(comp);
  });

  it('键盘 Enter / Space 触发 onOpen，其它按键不触发', () => {
    const comp = makeCardComp();
    renderCard(comp);
    const card = screen.getByRole('button', { name: '测试阵容，点击查看详情' });
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(card, { key: ' ' });
    expect(onOpen).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(card, { key: 'a' });
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith(comp);
  });

  it('收藏按钮：aria-pressed / 类名 / 点击回调且不冒泡打开卡片', () => {
    const comp = makeCardComp();
    const { rerender } = renderCard(comp);
    const fav = screen.getByRole('button', { name: '收藏' });
    expect(fav).toHaveAttribute('aria-pressed', 'false');
    expect(fav).toHaveAttribute('title', '收藏阵容');
    expect(fav).toHaveClass('icon-btn', 'star-btn');
    expect(fav).not.toHaveClass('is-active');
    expect(fav).toHaveTextContent('☆');

    fireEvent.click(fav);
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    expect(onToggleFavorite).toHaveBeenCalledWith(comp);
    expect(onOpen).not.toHaveBeenCalled();

    rerender(
      <CompCard
        comp={comp}
        isFavorite
        favoriteBusy
        inCompare={false}
        onOpen={onOpen}
        onToggleFavorite={onToggleFavorite}
        onToggleCompare={onToggleCompare}
      />,
    );
    const active = screen.getByRole('button', { name: '取消收藏' });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(active).toHaveAttribute('title', '取消收藏');
    expect(active).toHaveAttribute('aria-busy', 'true');
    expect(active).toHaveClass('icon-btn', 'star-btn', 'is-active', 'is-busy');
    expect(active).toHaveTextContent('★');
    fireEvent.click(active);
    expect(onToggleFavorite).toHaveBeenCalledTimes(2);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('对比按钮：aria-pressed / 文案 / 点击回调且不冒泡打开卡片', () => {
    const comp = makeCardComp();
    const { rerender } = renderCard(comp);
    const add = screen.getByRole('button', { name: '+ 对比' });
    expect(add).toHaveClass('btn', 'btn-xs', 'compare-toggle');
    expect(add).not.toHaveClass('is-active');
    expect(add).toHaveAttribute('aria-pressed', 'false');
    expect(add).toHaveAttribute('title', '加入对比篮（最多 3 个）');

    fireEvent.click(add);
    expect(onToggleCompare).toHaveBeenCalledTimes(1);
    expect(onToggleCompare).toHaveBeenCalledWith(comp);
    expect(onOpen).not.toHaveBeenCalled();

    rerender(
      <CompCard
        comp={comp}
        isFavorite={false}
        inCompare
        onOpen={onOpen}
        onToggleFavorite={onToggleFavorite}
        onToggleCompare={onToggleCompare}
      />,
    );
    const selected = screen.getByRole('button', { name: '✓ 已选' });
    expect(selected).toHaveClass('btn', 'btn-xs', 'compare-toggle', 'is-active');
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(selected).toHaveAttribute('title', '移出对比篮');
    fireEvent.click(selected);
    expect(onToggleCompare).toHaveBeenCalledTimes(2);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
