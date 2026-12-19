import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Augment } from '../../../types';
import { AugmentCard } from '../AugmentCard';

function makeAugment(overrides: Partial<Augment> = {}): Augment {
  return {
    key: 'aug-1',
    name: '法术风暴',
    description: '获得 %i:scaleAP% 法强',
    imageUrl: 'https://example.com/aug.png',
    rarity: 'gold',
    opTier: 'OP',
    ...overrides,
  };
}

describe('AugmentCard', () => {
  it('渲染图标/名称/评级徽章/稀有度/清洗后的描述，类名对齐旧卡片', () => {
    const { container } = render(<AugmentCard augment={makeAugment()} />);
    const card = container.querySelector('article.aug-card');
    expect(card).not.toBeNull();
    expect(card).toHaveClass('aug-card', 'aug-edge-op');

    const head = card?.querySelector('.aug-card-head');
    expect(head?.querySelector('.aug-icon')).toHaveAttribute('src', 'https://example.com/aug.png');
    expect(head?.querySelector('.aug-icon')).toHaveAttribute('alt', '法术风暴');
    expect(head?.querySelector('.aug-name')).toHaveTextContent('法术风暴');

    const tierBadge = head?.querySelector('.aug-tier-badge');
    expect(tierBadge).toHaveTextContent('OP');
    expect(tierBadge).toHaveClass('aug-tier-badge', 'aug-tier-op');
    expect(tierBadge).toHaveAttribute('title', 'OP.GG 编辑评级');

    const rarity = head?.querySelector('.aug-rarity');
    expect(rarity).toHaveTextContent('黄金');
    expect(rarity).toHaveClass('aug-rarity', 'aug-rarity-gold');

    const desc = card?.querySelector('.aug-desc');
    expect(desc).toHaveClass('aug-desc', 'selectable');
    expect(desc?.textContent).toBe('获得 （法强加成） 法强');
    expect(desc?.textContent).not.toContain('%i:');
  });

  it('描述清洗：已知占位符映射中文括注、未知去除、换行/特殊字符原样并按文本转义', () => {
    const description = '获得 %i:scaleAD% 与 %i:scaleHealth%，@Tag@ 保留?<br>\n下一行 %i:foo% %i:STAR%';
    const { container } = render(<AugmentCard augment={makeAugment({ description })} />);
    const desc = container.querySelector('.aug-desc');
    expect(desc?.textContent).toBe('获得 （攻击力加成） 与 （生命值加成），@Tag@ 保留?<br>\n下一行  （星级）');
    // `<br>` 按字面文本渲染，不解析为 HTML 元素
    expect(desc?.querySelector('br')).toBeNull();
    expect(desc?.innerHTML).toContain('&lt;br&gt;');
    expect(desc?.textContent).not.toContain('%i:');
  });

  it('稀有度 gold/silver/prismatic 标签，各评级类名正确', () => {
    const { container, rerender } = render(
      <AugmentCard augment={makeAugment({ rarity: 'silver', opTier: 'S' })} />,
    );
    expect(container.querySelector('.aug-rarity')).toHaveTextContent('白银');
    expect(container.querySelector('.aug-rarity')).toHaveClass('aug-rarity-silver');
    expect(container.querySelector('.aug-tier-badge')).toHaveTextContent('S');
    expect(container.querySelector('.aug-tier-badge')).toHaveClass('aug-tier-s');
    expect(container.querySelector('article')).toHaveClass('aug-edge-s');

    rerender(<AugmentCard augment={makeAugment({ rarity: 'prismatic', opTier: 'C' })} />);
    expect(container.querySelector('.aug-rarity')).toHaveTextContent('棱彩');
    expect(container.querySelector('.aug-rarity')).toHaveClass('aug-rarity-prismatic');
    expect(container.querySelector('.aug-tier-badge')).toHaveTextContent('C');
    expect(container.querySelector('article')).toHaveClass('aug-edge-c');
  });

  it('缺字段/空描述/未知评级与稀有度容错；非法图片走占位', () => {
    const { container, rerender } = render(
      <AugmentCard augment={{ name: '', description: '', imageUrl: 'javascript:alert(1)', opTier: 'A', rarity: '' }} />,
    );
    expect(screen.getByText('未命名符文')).toHaveClass('aug-name');
    expect(container.querySelector('.aug-desc')).toHaveTextContent('暂无描述');
    expect(container.querySelector('.aug-desc')).toHaveClass('aug-desc', 'muted');
    const fallback = container.querySelector('.aug-icon');
    expect(fallback).toHaveClass('img-fallback', 'aug-icon');
    expect(container.querySelector('article')).toHaveClass('aug-edge-a');
    expect(container.querySelector('.aug-rarity')).toHaveTextContent('稀有度未知');
    expect(container.querySelector('.aug-rarity')).toHaveClass('aug-rarity-unknown');

    rerender(<AugmentCard augment={null} />);
    expect(screen.getByText('未命名符文')).toBeInTheDocument();
    expect(container.querySelector('article')).toHaveClass('aug-edge-other');
    expect(container.querySelector('.aug-tier-badge')).toHaveTextContent('其他');
    expect(container.querySelector('.aug-rarity')).toHaveTextContent('稀有度未知');
    expect(container.querySelector('.aug-desc')).toHaveTextContent('暂无描述');
  });

  it('未知 opTier（含脏数据）/未知稀有度原文展示', () => {
    const dirty = JSON.parse(
      JSON.stringify({ name: '奇怪符文', description: '', imageUrl: '', opTier: 'D', rarity: 'Mythic' }),
    ) as Partial<Augment>;
    const { container } = render(<AugmentCard augment={dirty} />);
    expect(container.querySelector('.aug-tier-badge')).toHaveTextContent('其他');
    expect(container.querySelector('article')).toHaveClass('aug-edge-other');
    expect(container.querySelector('.aug-rarity')).toHaveTextContent('Mythic');
    expect(container.querySelector('.aug-rarity')).toHaveClass('aug-rarity-unknown');
    expect(container.querySelector('.aug-desc')).toHaveTextContent('暂无描述');
  });
});
