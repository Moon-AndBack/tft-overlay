import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TierBadge } from '../data/TierBadge';
import { TraitChip } from '../data/TraitChip';
import { StatsGrid } from '../data/StatsGrid';
import { PageOverview } from '../data/PageOverview';
import { CompTags } from '../data/CompTags';
import { UnitStrip } from '../data/UnitStrip';
import { BuildRow } from '../data/BuildRow';
import { Tag } from '../ui/Tag';
import { makeBuild, makeUnit } from './fixtures';

describe('TierBadge', () => {
  it('tier 类 + 可选尺寸类 + title', () => {
    const { container, rerender } = render(<TierBadge tier="s" size="sm" className="extra" />);
    const badge = container.querySelector('.tier-badge');
    expect(badge).toHaveClass('tier-badge', 'tier-badge-sm', 'tier-s', 'extra');
    expect(badge).toHaveAttribute('title', 'Tier S');
    expect(badge).toHaveTextContent('S');

    rerender(<TierBadge tier="op" />);
    const op = container.querySelector('.tier-badge');
    expect(op).toHaveClass('tier-badge', 'tier-op');
    expect(op).toHaveAttribute('title', 'Tier OP');
    expect(op).toHaveTextContent('OP');

    rerender(<TierBadge tier="X" />);
    const unknown = container.querySelector('.tier-badge');
    expect(unknown).toHaveClass('tier-badge', 'tier-none');
    expect(unknown).not.toHaveClass('tier-badge-sm');
    expect(unknown).toHaveAttribute('title', 'Tier 未知');
    expect(unknown).toHaveTextContent('—');
  });
});

describe('TraitChip', () => {
  it('图标 + 名称 + 计数 + 档位类与 data-tooltip 基础提示（不再输出 title）', () => {
    const { container } = render(
      <TraitChip
        trait={{ key: 'T1', name: '法师', imageUrl: 'https://img.test/t.png', count: 4, style: 'gold' }}
        className="extra"
      />,
    );
    const chip = container.querySelector('.trait-chip');
    expect(chip).toHaveClass('trait-chip', 'trait-style-gold', 'extra');
    expect(chip).toHaveAttribute('data-tooltip', '法师 · 黄金 · 4');
    expect(chip).not.toHaveAttribute('title');
    const img = container.querySelector('img.trait-icon');
    expect(img).toHaveAttribute('src', 'https://img.test/t.png');
    expect(img).toHaveAttribute('alt', '法师');
    expect(container.querySelector('.trait-name')).toHaveTextContent('法师');
    expect(container.querySelector('.trait-count')).toHaveTextContent('4');
  });

  it('showCount=false / 自定义 countText / 未知档位 / 缺省名称', () => {
    const { container, rerender } = render(
      <TraitChip trait={{ name: '法师', count: 4, style: 'gold' }} showCount={false} />,
    );
    expect(container.querySelector('.trait-count')).toBeNull();
    expect(container.querySelector('.trait-chip')).toHaveAttribute('data-tooltip', '法师 · 黄金');

    rerender(<TraitChip trait={{ name: '法师', count: 4, style: 'mystery' }} countText="3/5" />);
    const chip = container.querySelector('.trait-chip');
    expect(chip).toHaveClass('trait-chip', 'trait-style-none');
    expect(chip).toHaveAttribute('data-tooltip', '法师 · 3/5');
    expect(container.querySelector('.trait-count')).toHaveTextContent('3/5');

    rerender(<TraitChip trait={{ name: '', count: 0, style: '' }} countText="" />);
    expect(container.querySelector('.trait-name')).toHaveTextContent('未知羁绊');
    expect(container.querySelector('.trait-count')).toBeNull();
    expect(container.querySelector('.trait-chip')).toHaveAttribute('data-tooltip', '未知羁绊');
    expect(container.querySelector('.trait-chip')).not.toHaveAttribute('title');
    expect(container.querySelector('.trait-icon')).toHaveClass('img-fallback', 'img', 'trait-icon');
  });

  it('已激活且带 description/levels：data-tooltip 多行展示简介、当前档位与下一档并清洗占位符', () => {
    const { container } = render(
      <TraitChip
        className="trait-chip-lg"
        trait={{
          key: 'DA_Choreographer19',
          name: '编舞师',
          imageUrl: 'https://img.test/t2.png',
          count: 3,
          style: 'silver',
          description: '友军获得护盾；其他友军获得 %i:scaleDA%。',
          levels: [
            { count: 2, description: '(2)6% %i:scaleDA%' },
            { count: 3, description: '(3)9% %i:scaleDA%' },
            { count: 4, description: '(4)13% %i:scaleDA%' },
          ],
        }}
      />,
    );
    const chip = container.querySelector('.trait-chip');
    expect(chip).toHaveAttribute(
      'data-tooltip',
      [
        '编舞师 · 白银 · 3',
        '友军获得护盾；其他友军获得 （伤害增幅）。',
        '当前档位（3）：(3)9% （伤害增幅）',
        '下一档（4）：(4)13% （伤害增幅）',
      ].join('\n'),
    );
    expect(chip).not.toHaveAttribute('title');
  });

  it('未激活或旧快照缺 description/levels 时退化为单行基础提示；空档位只显示简介', () => {
    const { container, rerender } = render(
      <TraitChip
        trait={{
          key: 'T_old',
          name: '旧羁绊',
          imageUrl: '',
          count: 4,
          style: 'gold',
        }}
      />,
    );
    let chip = container.querySelector('.trait-chip');
    expect(chip).toHaveAttribute('data-tooltip', '旧羁绊 · 黄金 · 4');
    expect(chip?.getAttribute('data-tooltip')).not.toContain('\n');

    // 未激活（style 为空）即使带简介/档位也只显示基础行
    rerender(
      <TraitChip
        trait={{
          key: 'T_off',
          name: '未激活',
          imageUrl: '',
          count: 2,
          style: '',
          description: '简介',
          levels: [{ count: 2, description: '档位文案' }],
        }}
      />,
    );
    chip = container.querySelector('.trait-chip');
    expect(chip).toHaveAttribute('data-tooltip', '未激活 · 2');

    // unique 类 levels 为空：基础行 + 清洗后的简介
    rerender(
      <TraitChip
        trait={{
          key: 'T_unique',
          name: '独特羁绊',
          imageUrl: '',
          count: 1,
          style: 'unique',
          description: '获得 %i:scaleDR%。',
          levels: [],
        }}
      />,
    );
    chip = container.querySelector('.trait-chip');
    expect(chip).toHaveAttribute('data-tooltip', '独特羁绊 · 独特 · 1\n获得 （伤害减免）。');
  });
});

describe('StatsGrid', () => {
  it('渲染 stat-grid / stat-tile / stat-value / stat-label 与 title', () => {
    const { container } = render(
      <StatsGrid
        className="extra"
        tiles={[
          { label: '平均名次', value: '4.12', title: '越低越好' },
          { label: '场次', value: '1,234' },
        ]}
      />,
    );
    const grid = container.querySelector('.stat-grid');
    expect(grid).toHaveClass('stat-grid', 'extra');
    const tiles = Array.from(container.querySelectorAll('.stat-tile'));
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toHaveAttribute('title', '越低越好');
    expect(tiles[0].querySelector('.stat-value')).toHaveTextContent('4.12');
    expect(tiles[0].querySelector('.stat-label')).toHaveTextContent('平均名次');
    expect(tiles[1]).not.toHaveAttribute('title');
    expect(tiles[1].querySelector('.stat-value')).toHaveTextContent('1,234');
  });
});

describe('PageOverview', () => {
  it('parts 以 · 分隔，tags 进入 overview-badges', () => {
    const { container } = render(
      <PageOverview
        parts={[<span key="a">样本对局 100</span>, <span key="b">数据更新于 12-17</span>]}
        tags={[
          <Tag key="w" variant="warn">
            新补丁分析中
          </Tag>,
        ]}
      />,
    );
    const root = container.querySelector('.comps-overview');
    expect(root).not.toHaveAttribute('hidden');
    const line = container.querySelector('.overview-line');
    expect(line?.textContent).toBe('样本对局 100·数据更新于 12-17');
    expect(container.querySelectorAll('.overview-line .dot-sep')).toHaveLength(1);
    expect(container.querySelector('.overview-badges .tag.tag-warn')).toHaveTextContent('新补丁分析中');
  });

  it('空内容 / hidden 时设置 hidden 属性，仅渲染存在的区段', () => {
    const { container, rerender } = render(<PageOverview parts={[]} tags={[<span key="t">缓存</span>]} />);
    expect(container.querySelector('.overview-line')).toBeNull();
    expect(container.querySelector('.overview-badges')).toHaveTextContent('缓存');
    expect(container.querySelector('.comps-overview')).not.toHaveAttribute('hidden');

    rerender(<PageOverview parts={[]} tags={[]} />);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');

    rerender(<PageOverview parts={[<span key="a">内容</span>]} hidden />);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
  });
});

describe('CompTags', () => {
  it('费用 / 等级 / 运营标签与 title（不显示综合排名）', () => {
    const { container, rerender } = render(
      <CompTags comp={{ cost: 24.4, level: 9, isReroll: false }} />,
    );
    const tags = Array.from(container.querySelectorAll('.tag'));
    expect(tags.map((el) => el.textContent)).toEqual(['费用 24', '等级 9', '运营']);
    expect(tags[0]).toHaveClass('tag-cost');
    expect(tags[0]).toHaveAttribute('title', '阵容总费用');
    expect(tags[1]).toHaveClass('tag-level');
    expect(tags[2]).toHaveClass('tag-standard');
    expect(tags[2]).toHaveAttribute('title', '常规运营阵容');
    expect(container.querySelector('.tag-rank')).toBeNull();

    rerender(<CompTags comp={{ cost: 12, level: null, isReroll: true }} />);
    const next = Array.from(container.querySelectorAll('.tag'));
    expect(next.map((el) => el.textContent)).toEqual(['费用 12', '等级 —', '重抽']);
    expect(next[2]).toHaveClass('tag-reroll');
    expect(next[2]).toHaveAttribute('title', '赌狗 / 重抽阵容');
    expect(container.querySelector('.tag-rank')).toBeNull();
  });

  it('缺失字段时仍渲染基础标签', () => {
    const { container } = render(<CompTags comp={{ cost: 0, level: undefined }} />);
    expect(Array.from(container.querySelectorAll('.tag')).map((el) => el.textContent)).toEqual(['费用 0', '等级 —', '运营']);
  });
});

describe('UnitStrip', () => {
  it('默认最多 8 个头像 + 溢出 +N + 英雄总数', () => {
    const units = Array.from({ length: 10 }, (_, index) => makeUnit({ key: `U${index}`, name: `英雄${index}` }));
    const { container } = render(<UnitStrip units={units} />);
    const strip = container.querySelector('.unit-strip');
    expect(strip?.querySelectorAll('.unit-avatar')).toHaveLength(8);
    expect(strip?.querySelector('.unit-more')).toHaveTextContent('+2');
    expect(strip?.querySelector('.unit-more')).toHaveAttribute('title', '还有 2 个英雄未显示');
    expect(strip?.querySelector('.unit-strip-count')).toHaveTextContent('10 个英雄');
  });

  it('自定义 limit、无溢出与空列表', () => {
    const units = Array.from({ length: 5 }, (_, index) => makeUnit({ key: `U${index}` }));
    const { container, rerender } = render(<UnitStrip units={units} limit={3} />);
    expect(container.querySelectorAll('.unit-avatar')).toHaveLength(3);
    expect(container.querySelector('.unit-more')).toHaveTextContent('+2');
    expect(container.querySelector('.unit-strip-count')).toHaveTextContent('5 个英雄');

    rerender(<UnitStrip units={units} limit={8} />);
    expect(container.querySelectorAll('.unit-avatar')).toHaveLength(5);
    expect(container.querySelector('.unit-more')).toBeNull();

    rerender(<UnitStrip units={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('BuildRow', () => {
  it('装备图标+名、5 项指标与占比条 --bar-pct', () => {
    const build = makeBuild({
      items: [
        { key: 'I1', name: '无尽之刃', imageUrl: 'https://img.test/i1.png', category: 'core' },
        { key: 'I2', name: '破甲弓', imageUrl: '', category: 'core' },
      ],
      itemCount: 100,
      totalChampionCount: 400,
    });
    const { container } = render(<BuildRow build={build} />);
    const row = container.querySelector('.build-row');
    expect(row).not.toBeNull();
    const items = Array.from(container.querySelectorAll('.build-item'));
    expect(items.map((el) => el.querySelector('.build-item-name')?.textContent)).toEqual(['无尽之刃', '破甲弓']);
    expect(items[0]).toHaveAttribute('title', '无尽之刃');
    expect(items[0].querySelector('img.item-icon')).toHaveAttribute('src', 'https://img.test/i1.png');
    expect(items[1].querySelector('span.img-fallback.item-icon')).toHaveTextContent('破');

    const metrics = Array.from(container.querySelectorAll('.build-metric'));
    expect(metrics.map((m) => m.querySelector('.build-metric-label')?.textContent)).toEqual([
      '场次',
      '占比',
      '吃鸡率',
      '前四率',
      '平均名次',
    ]);
    expect(metrics.map((m) => m.querySelector('strong')?.textContent)).toEqual([
      '100',
      '25.0%',
      '15.00%',
      '55.00%',
      '4.10',
    ]);
    const fill = container.querySelector<HTMLElement>('.build-bar-fill');
    expect(container.querySelector('.build-bar')).toHaveAttribute('aria-hidden', 'true');
    expect(fill?.style.getPropertyValue('--bar-pct')).toBe('25.0%');
  });

  it('totalChampionCount<=0 时占比为 — 且条宽 0%；无装备显示“装备未知”', () => {
    const { container } = render(<BuildRow build={makeBuild({ items: [], totalChampionCount: 0, itemCount: 10 })} />);
    const metrics = Array.from(container.querySelectorAll('.build-metric strong')).map((el) => el.textContent);
    expect(metrics[1]).toBe('—');
    expect(container.querySelector<HTMLElement>('.build-bar-fill')?.style.getPropertyValue('--bar-pct')).toBe('0.0%');
    expect(container.querySelector('.build-row-main .muted')).toHaveTextContent('装备未知');
  });
});
