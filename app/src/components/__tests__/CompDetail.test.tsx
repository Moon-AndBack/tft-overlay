import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { dataCache } from '../../lib/dataCache';
import { ChampionHero } from '../data/ChampionHero';
import { CompDetailHero } from '../data/CompDetailHero';
import { CompDetailUnits } from '../data/CompDetailUnits';
import { UnlockNote } from '../data/UnlockNote';
import { META, makeChampion, makeChampionStats, makeComp, makeUnit } from './fixtures';

afterEach(() => {
  dataCache.clearCache();
});

describe('ChampionHero', () => {
  const champion = makeChampion({
    key: 'CH_AHRI',
    name: '阿狸',
    cost: 3,
    role: 'carry',
    unlock: ['需解锁条件'],
    traits: [
      { key: 'T1', name: '法师', imageUrl: 'https://img.test/t1.png' },
      { key: 'T2', name: '狐狸' },
    ],
  });

  it('page 变体：费用色头像、解锁块、标签、羁绊、统计', () => {
    const stats = makeChampionStats({ totalCount: 1234, avgPlacement: 4.12, top4Rate: 0.52, winRate: 0.15 });
    const { container } = render(<ChampionHero champion={champion} stats={stats} tier="MASTER" region="kr" />);
    const hero = container.querySelector('.champ-hero');
    expect(hero).toHaveClass('card', 'champ-hero');
    expect(hero).not.toHaveClass('rec-champ-hero');
    expect(screen.getByRole('heading', { level: 2, name: '阿狸' })).toHaveClass('champ-hero-name');

    const avatarWrap = container.querySelector('.champ-hero-avatar-wrap');
    expect(avatarWrap).toHaveAttribute('title', '解锁条件：需解锁条件');
    const avatar = container.querySelector('.champ-hero-avatar');
    expect(avatar).toHaveClass('champ-hero-avatar', 'cost-3', 'is-unlock');
    expect(avatar?.querySelector('img.champ-hero-img')).toHaveAttribute('src', 'https://img.test/c1.png');
    expect(avatarWrap?.querySelector('.unlock-badge')).toHaveTextContent('解');

    const tags = Array.from(container.querySelectorAll('.champ-hero-tags .tag'));
    expect(tags.map((el) => el.textContent)).toEqual(['3 费', '核心输出', '段位 大师']);
    expect(tags[0]).toHaveClass('tag-cost');
    expect(tags[1]).toHaveClass('tag-role');

    const unlock = container.querySelector('.champ-unlock');
    expect(unlock).toHaveAttribute('title', '解锁条件：需解锁条件');
    expect(unlock?.querySelector('.champ-unlock-badge')).toHaveTextContent('解锁');
    expect(unlock?.querySelector('.champ-unlock-text')).toHaveTextContent('需解锁条件');

    const traits = Array.from(container.querySelectorAll('.champ-hero-traits .trait-chip'));
    expect(traits).toHaveLength(2);
    expect(traits.map((el) => el.querySelector('.trait-name')?.textContent)).toEqual(['法师', '狐狸']);
    traits.forEach((el) => expect(el.querySelector('.trait-count')).toBeNull());

    expect(hero?.textContent).not.toContain('MASTER');
    expect(hero?.textContent).not.toContain('kr');
    const head = container.querySelector('.section-head');
    expect(head?.querySelector('.section-title')).toHaveTextContent('综合统计');
    expect(head?.querySelector('.section-meta')).toHaveTextContent('区域 韩服');
    const tiles = Array.from(container.querySelectorAll('.stat-grid.champ-stat-grid .stat-tile'));
    expect(tiles.map((tile) => tile.querySelector('.stat-label')?.textContent)).toEqual(['场次', '平均名次', '前四率', '吃鸡率']);
    expect(tiles.map((tile) => tile.querySelector('.stat-value')?.textContent)).toEqual(['1,234', '4.12', '52.00%', '15.00%']);
  });

  it('rec 变体追加 rec-champ-hero；无解锁/职业映射中文/缺省 tier 时不渲染对应标签', () => {
    const other = makeChampion({
      name: '未知职',
      cost: 0,
      role: 'APCaster',
      unlock: [],
      traits: [],
      stats: makeChampionStats({ totalCount: 0, avgPlacement: 0, top4Rate: 0, winRate: 0 }),
    });
    const { container } = render(<ChampionHero champion={other} variant="rec" />);
    const hero = container.querySelector('.champ-hero');
    expect(hero).toHaveClass('card', 'champ-hero', 'rec-champ-hero');
    expect(hero?.querySelector('.champ-unlock')).toBeNull();
    expect(hero?.querySelector('.unlock-badge')).toBeNull();
    expect(hero?.querySelector('.champ-hero-avatar')).not.toHaveClass('is-unlock');
    expect(hero?.querySelector('.champ-hero-avatar')).not.toHaveClass('cost-3');
    const tags = Array.from(container.querySelectorAll('.champ-hero-tags .tag')).map((el) => el.textContent);
    expect(tags).toEqual(['费用未知', '魔法术士']);
    expect(container.querySelector('.champ-hero-traits')).toBeNull();
    expect(container.querySelector('.section-head .section-meta')).toBeNull();
    const values = Array.from(container.querySelectorAll('.stat-value')).map((el) => el.textContent);
    expect(values).toEqual(['0', '0.00', '0.00%', '0.00%']);
  });

  it('空职业不渲染职业标签', () => {
    const { container } = render(<ChampionHero champion={makeChampion({ role: '', traits: [] })} />);
    expect(container.querySelector('.tag-role')).toBeNull();
  });
});

describe('CompDetailHero', () => {
  it('大 Tier 徽章、名称、标签组（含排名/难度、无重复 #rank）与 6 格统计', () => {
    const comp = makeComp({ tier: 'A', rank: 5, difficulty: 3, cost: 30, level: 8 });
    const { container } = render(<CompDetailHero comp={comp} />);
    const hero = container.querySelector('.detail-hero');
    expect(hero).toHaveClass('card', 'detail-hero');
    expect(hero?.querySelector('.tier-badge')).toHaveClass('tier-badge', 'tier-badge-lg', 'tier-a');
    expect(hero?.querySelector('.tier-badge')).toHaveTextContent('A');
    expect(screen.getByRole('heading', { level: 2, name: '测试阵容' })).toHaveClass('detail-title');
    const tags = Array.from(container.querySelectorAll('.comp-tags .tag'));
    expect(tags.map((el) => el.textContent)).toEqual(['费用 30', '等级 8', '运营', '排名 #5', '难度 3']);
    expect(container.querySelector('.tag-diff')).toHaveAttribute('title', '阵容难度');

    const grid = container.querySelector('.stat-grid.stat-grid-detail');
    const tiles = Array.from(grid?.querySelectorAll('.stat-tile') ?? []);
    expect(tiles).toHaveLength(6);
    expect(tiles.map((tile) => tile.querySelector('.stat-label')?.textContent)).toEqual([
      '平均名次',
      '前四率',
      '吃鸡率',
      '选取率',
      '场次',
      '评分',
    ]);
    expect(tiles[5].querySelector('.stat-value')?.textContent).toBe('9.50');
  });

  it('缺少有效 rank / difficulty 时不渲染对应标签；空名回退', () => {
    const comp = makeComp({ name: '', rank: 0, difficulty: null });
    const { container } = render(<CompDetailHero comp={comp} />);
    expect(screen.getByRole('heading', { level: 2, name: '未命名阵容' })).toBeInTheDocument();
    expect(container.querySelector('.tag-rank')).toBeNull();
    expect(container.querySelector('.tag-diff')).toBeNull();
    const tags = Array.from(container.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent);
    expect(tags).toEqual(['费用 24', '等级 9', '运营']);
  });

  it('需求徽章渲染在头卡标签区（带 title），旧快照缺失字段不渲染占位', () => {
    const comp = makeComp({
      requirementBadges: [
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
          imageUrl: '',
          description: '携带者获得【海之歌】羁绊。',
        },
      ],
    });
    const { container } = render(<CompDetailHero comp={comp} />);
    const req = container.querySelector('.detail-title-wrap .req-badges');
    expect(req).not.toBeNull();
    const els = Array.from(req?.querySelectorAll('.req-badge') ?? []);
    expect(els.map((el) => el.querySelector('.req-badge-text')?.textContent)).toEqual([
      '英雄强化 · 爆梗重拳',
      '必备：海之歌纹章',
    ]);
    expect(els[0]).toHaveClass('req-badge', 'is-augment');
    expect(els[0]).toHaveAttribute('title', '获得1个【瑟提】。');
    expect(els[1]).toHaveClass('req-badge', 'is-emblem');
    expect(els[1]).toHaveAttribute('title', '携带者获得【海之歌】羁绊。');
    // 原有 .tag 标签组不受影响
    expect(Array.from(container.querySelectorAll('.comp-tags .tag')).map((el) => el.textContent)).toEqual([
      '费用 24',
      '等级 9',
      '运营',
      '排名 #1',
      '难度 2',
    ]);

    const legacy = makeComp();
    delete (legacy as { requirementBadges?: unknown }).requirementBadges;
    const { container: legacyContainer } = render(<CompDetailHero comp={legacy} />);
    expect(legacyContainer.querySelector('.req-badges')).toBeNull();
  });
});

describe('CompDetailUnits', () => {
  const carry = makeUnit({
    key: 'A',
    name: '甲',
    cost: 3,
    star: 3,
    role: 'carry',
    isCore: true,
    unlock: ['条件A', '条件B'],
    items: [{ key: 'I1', name: '无尽之刃', imageUrl: 'https://img.test/i1.png' }],
  });
  const tank = makeUnit({ key: 'B', name: '乙', cost: 2, star: 2, role: 'tank', items: [], unlock: [] });
  const cap = makeUnit({ key: 'C', name: '丙', cost: 5, star: 1, role: 'cap', items: [], unlock: [] });
  const flex = makeUnit({ key: 'F', name: '丁', cost: 1, star: 1, role: 'carry', unlock: [], items: [] });

  it('主力按 carry / tank / other 分组，单位卡展示头像/星级/标签/解锁/装备', () => {
    const comp = makeComp({ units: [carry, tank, cap], flexUnits: [flex] });
    const { container } = render(<CompDetailUnits comp={comp} />);
    const sections = Array.from(container.querySelectorAll<HTMLElement>('.detail-section.card-soft'));
    expect(sections).toHaveLength(2);

    const main = sections[0];
    expect(within(main).getByRole('heading', { level: 3, name: '主力棋子' })).toBeInTheDocument();
    expect(main.querySelector('.section-meta')).toHaveTextContent('3 个');
    const groups = Array.from(main.querySelectorAll('.unit-group'));
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.querySelector('.role-pill')?.textContent)).toEqual(['核心输出', '前排坦克', '功能位 / 其他']);
    expect(groups[0].querySelector('.role-pill')).toHaveClass('role-pill', 'role-carry');
    expect(groups[1].querySelector('.role-pill')).toHaveClass('role-tank');
    expect(groups[2].querySelector('.role-pill')).toHaveClass('role-other');
    expect(groups.map((g) => g.querySelector('.unit-group-title .muted')?.textContent)).toEqual(['1', '1', '1']);

    const carryCard = groups[0].querySelector('.detail-unit');
    expect(carryCard).toHaveClass('detail-unit', 'is-core', 'is-unlock');
    expect(carryCard?.querySelector('.unit-avatar')).toHaveClass('unit-avatar-lg', 'cost-3', 'is-core');
    expect(carryCard?.querySelector('.unit-avatar .unit-star')).toBeNull();
    expect(carryCard?.querySelector('.unit-avatar .unlock-badge')).toHaveTextContent('解');
    expect(carryCard?.querySelector('.detail-unit-name-text')).toHaveTextContent('甲');
    expect(carryCard?.querySelector('.detail-unit-stars')).toHaveTextContent('★★★');
    expect(carryCard?.querySelector('.detail-unit-stars')).toHaveAttribute('title', '3 星');
    expect(Array.from(carryCard?.querySelectorAll('.detail-unit-meta .tag') ?? []).map((el) => el.textContent)).toEqual([
      '3 费',
      '核心',
      '核心输出',
    ]);
    const note = carryCard?.querySelector('.unit-unlock');
    expect(note).toHaveAttribute('title', '解锁条件：条件A；条件B');
    expect(note?.textContent).toBe('解锁：条件A；条件B');
    const item = carryCard?.querySelector('.detail-item');
    expect(item).toHaveAttribute('title', '无尽之刃');
    expect(item?.querySelector('img.item-icon')).toHaveAttribute('src', 'https://img.test/i1.png');
    expect(item?.querySelector('.detail-item-name')).toHaveTextContent('无尽之刃');

    const tankCard = groups[1].querySelector('.detail-unit');
    expect(tankCard).not.toHaveClass('is-core');
    expect(tankCard).not.toHaveClass('is-unlock');
    expect(tankCard?.querySelector('.unit-unlock')).toBeNull();
    expect(tankCard?.querySelector('.detail-unit-meta .tag-core')).toBeNull();
    expect(tankCard?.querySelector('.detail-unit-noitems')).toHaveTextContent('无推荐装备');
    expect(Array.from(tankCard?.querySelectorAll('.detail-unit-meta .tag') ?? []).map((el) => el.textContent)).toEqual([
      '2 费',
      '前排坦克',
    ]);

    const flexSection = sections[1];
    expect(within(flexSection).getByRole('heading', { level: 3, name: '灵活位' })).toBeInTheDocument();
    expect(flexSection.querySelector('.section-meta')).toHaveTextContent('1 个 · 可视局势替换');
    const flexCard = flexSection.querySelector('.detail-unit');
    expect(flexCard?.querySelector('.unit-avatar')).toHaveClass('cost-1');
    const flexTags = Array.from(flexCard?.querySelectorAll('.detail-unit-meta .tag') ?? []).map((el) => el.textContent);
    expect(flexTags).toEqual(['1 费', '核心输出', '灵活位']);
  });

  it('单位卡根 data-tooltip 含 名称/星级/核心/解锁 + 技能；头像 title 含技能且子元素 title 独立', () => {
    dataCache.setChampions('global', {
      champions: [
        makeChampion({
          key: 'A',
          name: '甲',
          ability: { name: '技能甲', description: '造成 %i:scaleAP% 伤害', imageUrl: '' },
        }),
      ],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });
    const comp = makeComp({ units: [carry, tank], flexUnits: [] });
    const { container } = render(<CompDetailUnits comp={comp} />);
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.detail-unit'));
    expect(cards).toHaveLength(2);

    const carryCard = cards[0];
    const expectedTip = '甲 · 核心 · 3星 · 解锁：条件A；条件B\n技能：技能甲\n造成 （法强加成） 伤害';
    expect(carryCard).toHaveAttribute('data-tooltip', expectedTip);
    expect(carryCard).not.toHaveAttribute('title');
    const avatar = carryCard.querySelector<HTMLElement>('.unit-avatar');
    expect(avatar).toHaveAttribute('title', expectedTip);
    // 内部子元素保留各自独立 title（closest 优先命中子元素，不会两层叠加）
    expect(carryCard.querySelector('.detail-unit-stars')).toHaveAttribute('title', '3 星');
    expect(carryCard.querySelector('.unit-unlock')).toHaveAttribute('title', '解锁条件：条件A；条件B');
    expect(carryCard.querySelector('.detail-item')).toHaveAttribute('title', '无尽之刃');

    // 无缓存/无 ability 的单位：data-tooltip 退化为原信息，不出现技能段
    const tankCard = cards[1];
    expect(tankCard).toHaveAttribute('data-tooltip', '乙 · 2星');
    expect(tankCard.getAttribute('data-tooltip')).not.toContain('技能：');
  });

  it('空阵容：主力区块显示暂无棋子数据且不渲染灵活位区块', () => {
    const { container } = render(<CompDetailUnits comp={makeComp({ units: [], flexUnits: [], traits: [] })} />);
    expect(container.querySelectorAll('.detail-section.card-soft')).toHaveLength(1);
    expect(container.querySelector('.section-meta')).toHaveTextContent('0 个');
    expect(container.querySelector('.unit-group')).toBeNull();
    expect(screen.getByText('暂无棋子数据')).toHaveClass('muted');
    expect(container.textContent).not.toContain('灵活位');
  });
});

describe('UnlockNote', () => {
  it('inline / compact / champion 三种变体与多条件连接', () => {
    const { container, rerender } = render(<UnlockNote unlock={['条件A', ' ', '条件B']} variant="inline" />);
    const inline = container.querySelector('.unit-unlock');
    expect(inline).toHaveAttribute('title', '解锁条件：条件A；条件B');
    expect(inline?.querySelector('.unit-unlock-text')).toHaveTextContent('条件A；条件B');
    expect(inline?.textContent).toBe('解锁：条件A；条件B');

    rerender(<UnlockNote unlock={['条件A', '条件B']} variant="compact" />);
    const compact = container.querySelector('.unit-unlock');
    expect(compact).toHaveClass('unit-unlock', 'is-compact');
    expect(compact?.textContent).toBe('解锁：条件A；条件B');

    rerender(<UnlockNote unlock={['条件A', '条件B']} variant="champion" />);
    const champ = container.querySelector('.champ-unlock');
    expect(champ).toHaveAttribute('title', '解锁条件：条件A；条件B');
    expect(champ?.querySelector('.champ-unlock-badge')).toHaveTextContent('解锁');
    expect(champ?.querySelector('.champ-unlock-text')).toHaveTextContent('条件A；条件B');

    rerender(<UnlockNote unlock={[]} variant="champion" />);
    expect(container).toBeEmptyDOMElement();
  });
});
