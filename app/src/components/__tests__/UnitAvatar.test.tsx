import { render, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UnitAvatar } from '../data/UnitAvatar';
import { dataCache } from '../../lib/dataCache';
import { META, makeChampion } from './fixtures';

afterEach(() => {
  dataCache.clearCache();
});

function avatarOf(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('.unit-avatar');
  if (!el) throw new Error('unit-avatar not rendered');
  return el;
}

describe('UnitAvatar', () => {
  it('费用 1..5 / 7 输出 cost-N 类，0 / 6 / 缺失不输出费用类', () => {
    const costs: Array<number | undefined> = [1, 2, 3, 4, 5, 7, 0, 6, undefined];
    const { container } = render(
      <div>
        {costs.map((cost, index) => (
          <UnitAvatar key={index} unit={{ name: `英雄${index}`, cost }} />
        ))}
      </div>,
    );
    const avatars = Array.from(container.querySelectorAll<HTMLElement>('.unit-avatar'));
    expect(avatars).toHaveLength(costs.length);
    expect(avatars.slice(0, 6).map((el) => ['cost-1', 'cost-2', 'cost-3', 'cost-4', 'cost-5', 'cost-7'].find((c) => el.classList.contains(c)))).toEqual([
      'cost-1',
      'cost-2',
      'cost-3',
      'cost-4',
      'cost-5',
      'cost-7',
    ]);
    avatars.slice(6).forEach((el) => expect(el.className).not.toMatch(/\bcost-\d\b/));
  });

  it('核心 / 星级 / 解锁 / shared 类名与 title 文案', () => {
    const { container } = render(
      <UnitAvatar
        unit={{
          key: 'U9',
          name: '阿狸',
          imageUrl: 'https://img.test/ahri.png',
          cost: 4,
          star: 3,
          isCore: true,
          unlock: ['守卫', '破败'],
        }}
        shared
      />,
    );
    const el = avatarOf(container);
    expect(el).toHaveClass('unit-avatar', 'unit-avatar-md', 'cost-4', 'is-core', 'is-shared', 'is-unlock');
    expect(el).toHaveAttribute('title', '阿狸 · 核心 · 3星 · 解锁：守卫；破败');
    expect(within(el).getByRole('img', { name: '阿狸' })).toHaveClass('img', 'unit-avatar-img');
    expect(el.querySelector('.unit-star')?.textContent).toBe('★★★');
    expect(el.querySelector('.unit-core-dot')).toHaveTextContent('核');
    expect(el.querySelector('.unit-core-dot')).toHaveAttribute('title', '核心棋子');
    expect(el.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(el.querySelector('.unlock-badge')).toHaveAttribute('aria-hidden', 'true');
  });

  it('无核心/无解锁时不渲染角标；showStar / showCore 可关闭', () => {
    const { container, rerender } = render(<UnitAvatar unit={{ name: '普通', cost: 2, star: 2 }} />);
    let el = avatarOf(container);
    expect(el).toHaveClass('unit-avatar', 'cost-2');
    expect(el).not.toHaveClass('is-core', 'is-unlock', 'is-shared');
    expect(el).toHaveAttribute('title', '普通 · 2星');
    expect(el.querySelector('.unit-core-dot')).toBeNull();
    expect(el.querySelector('.unlock-badge')).toBeNull();
    expect(el.querySelector('.unit-star')?.textContent).toBe('★★');

    rerender(<UnitAvatar unit={{ name: '普通', cost: 2, star: 2, isCore: true }} showStar={false} showCore={false} size="lg" />);
    el = avatarOf(container);
    expect(el).toHaveClass('unit-avatar-lg', 'is-core');
    expect(el.querySelector('.unit-star')).toBeNull();
    expect(el.querySelector('.unit-core-dot')).toBeNull();
    expect(el).toHaveAttribute('title', '普通 · 核心 · 2星');
  });

  it('星级夹取到 1..3，缺省 1 星；尺寸 sm', () => {
    const { container } = render(
      <div>
        <UnitAvatar unit={{ name: '高星', star: 5 }} size="sm" />
        <UnitAvatar unit={{ name: '零星', star: 0 }} />
        <UnitAvatar unit={{ name: '缺省' }} />
      </div>,
    );
    const avatars = Array.from(container.querySelectorAll<HTMLElement>('.unit-avatar'));
    expect(avatars[0]).toHaveClass('unit-avatar-sm');
    expect(avatars[0].querySelector('.unit-star')?.textContent).toBe('★★★');
    expect(avatars[1].querySelector('.unit-star')?.textContent).toBe('★');
    expect(avatars[2].querySelector('.unit-star')?.textContent).toBe('★');
    expect(avatars[2]).toHaveAttribute('title', '缺省 · 1星');
  });

  it('缺 cost / unlock 字段时经 dataCache.lookupChampion 回退；显式 unlock=[] 不再回退', () => {
    dataCache.setChampions('global', {
      champions: [makeChampion({ key: 'CH9', name: '九号英雄', cost: 4, unlock: ['需解锁A'] })],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });

    const { container, rerender } = render(<UnitAvatar unit={{ key: 'CH9', name: '九号英雄' }} />);
    let el = avatarOf(container);
    expect(el).toHaveClass('cost-4', 'is-unlock');
    expect(el.querySelector('.unlock-badge')).not.toBeNull();
    expect(el).toHaveAttribute('title', '九号英雄 · 1星 · 解锁：需解锁A');

    rerender(<UnitAvatar unit={{ key: 'CH9', name: '九号英雄', unlock: [] }} />);
    el = avatarOf(container);
    expect(el).not.toHaveClass('is-unlock');
    expect(el.querySelector('.unlock-badge')).toBeNull();

    rerender(<UnitAvatar unit={{ key: 'CH9', name: '九号英雄', cost: 5, unlock: ['自有条件'] }} />);
    el = avatarOf(container);
    expect(el).toHaveClass('cost-5', 'is-unlock');
    expect(el).toHaveAttribute('title', '九号英雄 · 1星 · 解锁：自有条件');
  });

  it('设置 champions 缓存（含 ability）后 title 追加技能段并清洗描述', () => {
    dataCache.setChampions('global', {
      champions: [
        makeChampion({
          key: 'CH_ASHE',
          name: '艾希',
          ability: { name: '射手的专注', description: '被动：获得 %i:scaleAP% 并普攻', imageUrl: '' },
        }),
      ],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });
    const { container } = render(
      <UnitAvatar unit={{ key: 'CH_ASHE', name: '艾希', cost: 3, star: 3, isCore: true }} />,
    );
    const el = avatarOf(container);
    expect(el).toHaveAttribute(
      'title',
      '艾希 · 核心 · 3星\n技能：射手的专注\n被动：获得 （法强加成） 并普攻',
    );
  });

  it('无缓存、无 ability 或清洗后描述为空时不追加技能段（保持旧 title）', () => {
    const { container, rerender } = render(<UnitAvatar unit={{ key: 'CH_NONE', name: '无缓存' }} />);
    expect(avatarOf(container)).toHaveAttribute('title', '无缓存 · 1星');

    dataCache.setChampions('global', {
      champions: [
        makeChampion({
          key: 'CH_EMPTY',
          name: '空技能',
          ability: { name: '空', description: ' %i:unknown% ', imageUrl: '' },
        }),
      ],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });
    rerender(<UnitAvatar unit={{ key: 'CH_EMPTY', name: '空技能' }} />);
    const el = avatarOf(container);
    expect(el).toHaveAttribute('title', '空技能 · 1星');
    expect(el.getAttribute('title')).not.toContain('技能：');
  });

  it('头像地址非法时使用 SafeImg 占位（alt 首字）', () => {
    const { container } = render(<UnitAvatar unit={{ name: '阿狸', imageUrl: 'javascript:alert(1)', cost: 3 }} />);
    const el = avatarOf(container);
    expect(el.querySelector('img')).toBeNull();
    const fallback = within(el).getByRole('img', { name: '阿狸' });
    expect(fallback).toHaveClass('img-fallback', 'img', 'unit-avatar-img');
    expect(fallback).toHaveTextContent('阿');
  });
});
