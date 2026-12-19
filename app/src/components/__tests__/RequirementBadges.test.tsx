import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RequirementBadge } from '../../types';
import { RequirementBadges } from '../data/RequirementBadges';

const AUGMENT: RequirementBadge = {
  type: 'augment',
  key: 'DA_Sett19_HeroAugment',
  name: '爆梗重拳',
  imageUrl: 'https://img.test/aug.png',
  description: '获得1个【瑟提】。',
};

describe('RequirementBadges 需求徽章', () => {
  it('augment 显示英雄强化 · 名称，emblem 显示必备：名称，未知类型保留名称；title=description 且图标走 SafeImg', () => {
    const emblems: RequirementBadge[] = [
      {
        type: 'emblem',
        key: 'DA_Oceansong19_Emblem',
        name: '海之歌纹章',
        imageUrl: '',
        description: '携带者获得【海之歌】羁绊。',
      },
      { type: 'other', key: 'X', name: '特殊需求', imageUrl: '', description: '' },
    ];
    const { container } = render(
      <RequirementBadges badges={[AUGMENT, ...emblems]} className="extra" />,
    );
    const root = container.querySelector('.req-badges');
    expect(root).toHaveClass('req-badges', 'extra');
    const els = Array.from(root?.querySelectorAll('.req-badge') ?? []);
    expect(els).toHaveLength(3);

    expect(els[0]).toHaveClass('req-badge', 'is-augment');
    expect(els[0]).toHaveAttribute('title', '获得1个【瑟提】。');
    expect(els[0].querySelector('.req-badge-text')).toHaveTextContent('英雄强化 · 爆梗重拳');
    const icon = els[0].querySelector('img.req-badge-icon');
    expect(icon).toHaveAttribute('src', 'https://img.test/aug.png');
    expect(icon).toHaveAttribute('alt', '');

    expect(els[1]).toHaveClass('req-badge', 'is-emblem');
    expect(els[1]).toHaveAttribute('title', '携带者获得【海之歌】羁绊。');
    expect(els[1].querySelector('.req-badge-text')).toHaveTextContent('必备：海之歌纹章');
    const fallback = els[1].querySelector('span.req-badge-icon');
    expect(fallback).toHaveClass('img-fallback');
    expect(fallback).toHaveTextContent('纹');

    expect(els[2]).toHaveClass('req-badge', 'is-other');
    expect(els[2]).toHaveAttribute('title', '特殊需求');
    expect(els[2].querySelector('.req-badge-text')).toHaveTextContent('特殊需求');
    expect(els[2].querySelector('span.req-badge-icon')).toHaveTextContent('需');
  });

  it('description 为空时 title 回退名称；名称为空时仅显示类型标签', () => {
    const badges: RequirementBadge[] = [
      { type: 'augment', key: '', name: '', imageUrl: '', description: '' },
      { type: 'emblem', key: '', name: '', imageUrl: '', description: '只有描述' },
      { type: 'augment', key: 'N', name: '无名描述强化', imageUrl: '', description: '' },
    ];
    const { container } = render(<RequirementBadges badges={badges} />);
    const els = Array.from(container.querySelectorAll('.req-badge'));
    expect(els[0].querySelector('.req-badge-text')).toHaveTextContent('英雄强化');
    expect(els[0]).toHaveAttribute('title', '英雄强化');
    expect(els[1].querySelector('.req-badge-text')).toHaveTextContent('必备');
    expect(els[1]).toHaveAttribute('title', '只有描述');
    expect(els[2]).toHaveAttribute('title', '无名描述强化');
  });

  it('空数组 / null / undefined / 非数组不渲染占位；脏元素跳过并保留剩余顺序', () => {
    const { container, rerender } = render(<RequirementBadges badges={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RequirementBadges badges={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RequirementBadges badges={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RequirementBadges badges={'bad' as unknown as RequirementBadge[]} />);
    expect(container).toBeEmptyDOMElement();

    const dirty = [
      null,
      3,
      'x',
      { type: 'augment', key: 'K1', name: '有效徽章', imageUrl: '', description: '' },
      undefined,
    ] as unknown as RequirementBadge[];
    rerender(<RequirementBadges badges={dirty} />);
    const els = Array.from(container.querySelectorAll('.req-badge'));
    expect(els).toHaveLength(1);
    expect(els[0].querySelector('.req-badge-text')).toHaveTextContent('英雄强化 · 有效徽章');
  });
});
