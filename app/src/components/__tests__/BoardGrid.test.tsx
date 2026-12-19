import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildBoardModel } from '../../lib/board';
import { dataCache } from '../../lib/dataCache';
import { BoardGrid } from '../data/BoardGrid';
import { BoardCell } from '../data/BoardCell';
import { META, makeChampion, makeComp, makePositioning, makeUnit } from './fixtures';

afterEach(() => {
  dataCache.clearCache();
});

function makeBoardFixture() {
  const comp = makeComp({
    units: [
      makeUnit({ key: 'A', name: '甲', imageUrl: 'https://img.test/a.png', cost: 2, star: 2, isCore: true }),
      makeUnit({ key: 'B', name: '乙', imageUrl: 'https://img.test/b.png', cost: 4, star: 1, isCore: false }),
    ],
    flexUnits: [makeUnit({ key: 'F', name: '丙', imageUrl: 'https://img.test/f.png', cost: 5, star: 3 })],
  });
  const positioning = makePositioning({
    units: [
      { championKey: 'A', name: '甲', cell: 0, concentration: 0.5, sampleN: 10, cost: 0, unlock: ['条件1'] },
      { championKey: 'B', name: '乙', cell: 1, concentration: 0.65, sampleN: 12, cost: 0, unlock: [] },
      { championKey: 'F', name: '丙', cell: 27, concentration: 0.8, sampleN: 8, cost: 0, unlock: [] },
      { championKey: 'B', name: '乙', cell: 0, concentration: 0.5, sampleN: 10, cost: 0, unlock: [] },
      { championKey: 'A', name: '甲', cell: 99, concentration: 0.5, sampleN: 10, cost: 0, unlock: [] },
    ],
  });
  return { comp, positioning, model: buildBoardModel(comp, positioning) };
}

describe('BoardGrid / BoardCell', () => {
  it('内联 CSS 变量、4 行布局、第 2/4 行 is-offset 与行标签', () => {
    const { model } = makeBoardFixture();
    const { container } = render(<BoardGrid model={model} />);
    const board = container.querySelector<HTMLElement>('.board');
    expect(board).not.toBeNull();
    expect(board?.style.getPropertyValue('--board-cols')).toBe('7');
    expect(board?.style.getPropertyValue('--board-2c')).toBe('14');
    expect(board?.style.getPropertyValue('--board-2c1')).toBe('15');

    const rows = Array.from(container.querySelectorAll<HTMLElement>('.board-row'));
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveClass('board-row', 'is-offset');
    expect(rows[3]).toHaveClass('board-row', 'is-offset');
    expect(rows[0]).not.toHaveClass('is-offset');
    expect(rows[2]).not.toHaveClass('is-offset');

    const labels = rows.map((row) => row.querySelector('.board-row-label') as HTMLElement);
    expect(labels.map((el) => el.textContent)).toEqual(['前排', '中排', '中排', '后排']);
    expect(labels[0]).toHaveClass('board-row-label', 'is-front');
    expect(labels[3]).toHaveClass('board-row-label', 'is-back');
    expect(labels[1]).not.toHaveClass('is-front');
    expect(labels[1]).not.toHaveClass('is-back');

    const cellsHost = rows[0].querySelector<HTMLElement>('.board-row-cells');
    expect(cellsHost?.style.getPropertyValue('--board-cols')).toBe('7');
    expect(container.querySelectorAll('.board-cell')).toHaveLength(28);
    expect(container.querySelectorAll('.board-cell.is-empty')).toHaveLength(25);
    expect(container.querySelectorAll('.board-cell.is-occupied')).toHaveLength(3);
  });

  it('占用格：费用类、核心、星级、解锁角标、姓名与 title', () => {
    const { model } = makeBoardFixture();
    const { container } = render(<BoardGrid model={model} />);
    const rows = Array.from(container.querySelectorAll('.board-row'));
    const cellA = rows[0].querySelectorAll<HTMLElement>('.board-cell')[0];
    expect(cellA).toHaveClass('board-cell', 'is-occupied', 'cost-2', 'is-unlock');
    expect(cellA).toHaveAttribute('title', '甲 · 核心 · 集中度 50% · 样本 10 · 解锁：条件1');
    expect(cellA.querySelector('.board-unit')).toHaveClass('board-unit', 'is-core');
    const imgA = cellA.querySelector('img');
    expect(imgA).toHaveAttribute('src', 'https://img.test/a.png');
    expect(imgA).toHaveAttribute('alt', '甲');
    expect(imgA).toHaveClass('img', 'board-unit-img');
    const star = cellA.querySelector('.board-unit-star');
    expect(star).toHaveTextContent('★★');
    expect(star).toHaveAttribute('aria-label', '2 星');
    expect(cellA.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(cellA.querySelector('.board-unit-name')).toHaveTextContent('甲');

    const cellB = rows[0].querySelectorAll<HTMLElement>('.board-cell')[1];
    expect(cellB).toHaveClass('is-occupied', 'cost-4');
    expect(cellB).not.toHaveClass('is-unlock');
    expect(cellB.querySelector('.unlock-badge')).toBeNull();
    expect(cellB.querySelector('.board-unit-star')).toBeNull();
    expect(cellB.querySelector('.board-unit')).not.toHaveClass('is-core');
    expect(cellB).toHaveAttribute('title', '乙 · 集中度 65% · 样本 12');

    const cellF = rows[3].querySelectorAll<HTMLElement>('.board-cell')[6];
    expect(cellF).toHaveClass('is-occupied', 'cost-5');
    expect(cellF.querySelector('.board-unit-name')).toHaveTextContent('丙');
    expect(cellF.querySelector('.board-unit-star')).toHaveTextContent('★★★');
    expect(cellF.querySelector('.board-unit-star')).toHaveAttribute('aria-label', '3 星');
  });

  it('有 champions 缓存（含 ability）时棋盘格 title 追加技能段并清洗描述；无 ability 不追加', () => {
    dataCache.setChampions('global', {
      champions: [
        makeChampion({
          key: 'A',
          name: '甲',
          ability: { name: '冰霜射击', description: '造成 %i:scaleAP% 伤害', imageUrl: '' },
        }),
      ],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });
    const { model } = makeBoardFixture();
    const { container } = render(<BoardGrid model={model} />);
    const rows = Array.from(container.querySelectorAll('.board-row'));
    const cellA = rows[0].querySelectorAll<HTMLElement>('.board-cell')[0];
    expect(cellA).toHaveAttribute(
      'title',
      '甲 · 核心 · 集中度 50% · 样本 10 · 解锁：条件1\n技能：冰霜射击\n造成 （法强加成） 伤害',
    );
    const cellB = rows[0].querySelectorAll<HTMLElement>('.board-cell')[1];
    expect(cellB).toHaveAttribute('title', '乙 · 集中度 65% · 样本 12');
    expect(cellB.getAttribute('title')).not.toContain('技能：');
  });

  it('BoardCell 直接渲染：数据缓存命中时 title 含技能，无缓存时退化为 unit.title', () => {
    const unit = {
      key: 'K1',
      name: '棋子甲',
      imageUrl: 'https://img.test/k1.png',
      costClass: 'cost-3',
      unlock: [],
      unlockText: '',
      isCore: false,
      star: 1,
      concentration: 0.5,
      sampleN: 20,
      title: '棋子甲 · 集中度 50% · 样本 20',
    };
    dataCache.setChampions('global', {
      champions: [
        makeChampion({
          key: 'K1',
          name: '棋子甲',
          ability: { name: '技能一', description: '获得 %i:scaleAD% 攻击力', imageUrl: '' },
        }),
      ],
      meta: META,
      cache: { fromCache: false, cachedAt: null },
    });
    const cached = render(<BoardCell cell={{ cellIndex: 0, unit }} />);
    expect(cached.container.querySelector('.board-cell')).toHaveAttribute(
      'title',
      '棋子甲 · 集中度 50% · 样本 20\n技能：技能一\n获得 （攻击力加成） 攻击力',
    );
    cached.unmount();

    dataCache.clearCache();
    const plain = render(
      <BoardCell
        cell={{
          cellIndex: 0,
          unit: { ...unit, key: 'K_NONE', title: '无缓存棋子 · 集中度 50% · 样本 20' },
        }}
      />,
    );
    expect(plain.container.querySelector('.board-cell')).toHaveAttribute(
      'title',
      '无缓存棋子 · 集中度 50% · 样本 20',
    );
  });

  it('空格占位 .board-cell.is-empty（aria-hidden）', () => {
    const { model } = makeBoardFixture();
    const { container } = render(<BoardGrid model={model} />);
    const row = container.querySelectorAll('.board-row')[1];
    const cells = Array.from(row.querySelectorAll<HTMLElement>('.board-cell'));
    expect(cells).toHaveLength(7);
    cells.forEach((cell) => {
      expect(cell).toHaveClass('board-cell', 'is-empty');
      expect(cell).toHaveAttribute('aria-hidden', 'true');
      expect(cell).toBeEmptyDOMElement();
    });
  });
});
