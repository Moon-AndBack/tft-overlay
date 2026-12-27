import { describe, expect, it } from 'vitest';
import type { Champion } from '../../types';
import { createEmptyBoard, createSimUnit, placeUnit } from './logic';
import { buildTraitMetaIndex, computeBoardSynergies, countUniqueUnits } from './synergy';

function makeChamp(key: string, name: string, traits: Array<{ key: string; name: string; imageUrl?: string }>): Champion {
  return {
    key,
    name,
    cost: 1,
    imageUrl: '',
    traits: traits.map((t) => ({ key: t.key, name: t.name, imageUrl: t.imageUrl ?? '' })),
    stats: { totalCount: 0, winCount: 0, top4Count: 0, avgPlacement: 0, winRate: 0, top4Rate: 0 },
    ability: { name: '', description: '', imageUrl: '' },
    role: '',
    unlock: [],
  };
}

const MAGE_TRAIT = { key: 'T_MAGE', name: '法师', imageUrl: 'm.png', count: 2, style: 'bronze', description: '法师羁绊', levels: [{ count: 2, description: '2档' }, { count: 4, description: '4档' }, { count: 6, description: '6档' }] };
const WAR_TRAIT = { key: 'T_WAR', name: '战士', imageUrl: 'w.png', count: 2, style: 'bronze', description: '战士羁绊', levels: [{ count: 2, description: '2档' }, { count: 4, description: '4档' }] };

const COMP_A: unknown = { id: 'c1', name: 'A', traits: [MAGE_TRAIT, WAR_TRAIT] };
const COMP_B: unknown = { id: 'c2', name: 'B', traits: [{ ...MAGE_TRAIT, count: 4, style: 'silver' }] };

describe('buildTraitMetaIndex', () => {
  it('聚合羁绊元数据并记录各档位 style', () => {
    const meta = buildTraitMetaIndex([COMP_A, COMP_B]);
    const mage = meta.get('T_MAGE');
    expect(mage?.name).toBe('法师');
    expect(mage?.description).toBe('法师羁绊');
    expect(mage?.levels.map((l) => l.count)).toEqual([2, 4, 6]);
    expect(mage?.styleByCount['2']).toBe('bronze');
    expect(mage?.styleByCount['4']).toBe('silver');
  });

  it('忽略脏数据', () => {
    const meta = buildTraitMetaIndex([null, {}, { traits: [null, { name: '' }] }]);
    expect(meta.size).toBe(0);
  });
});

describe('computeBoardSynergies', () => {
  const champions = [
    makeChamp('C1', '安妮', [{ key: 'T_MAGE', name: '法师' }]),
    makeChamp('C2', '拉克丝', [{ key: 'T_MAGE', name: '法师' }, { key: 'T_STAR', name: '星光' }]),
    makeChamp('C3', '盖伦', [{ key: 'T_WAR', name: '战士' }]),
  ];
  const meta = buildTraitMetaIndex([COMP_A, COMP_B]);

  it('空棋盘返回空数组', () => {
    expect(computeBoardSynergies(createEmptyBoard(), champions, meta)).toEqual([]);
  });

  it('按唯一棋子 key 统计羁绊数量，重复同英雄不重复计数', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'C1', name: '安妮' }));
    board = placeUnit(board, 1, createSimUnit({ key: 'C1', name: '安妮' })); // duplicate
    board = placeUnit(board, 2, createSimUnit({ key: 'C2', name: '拉克丝' }));
    const result = computeBoardSynergies(board, champions, meta);
    const mage = result.find((s) => s.key === 'T_MAGE');
    expect(mage?.count).toBe(2); // C1 + C2, duplicate C1 ignored
    expect(mage?.active).toBe(true);
    expect(mage?.style).toBe('bronze');
  });

  it('未达到档位时为 inactive 且无颜色，但仍显示', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'C1', name: '安妮' }));
    const result = computeBoardSynergies(board, champions, meta);
    const mage = result.find((s) => s.key === 'T_MAGE');
    expect(mage?.count).toBe(1);
    expect(mage?.active).toBe(false);
    expect(mage?.style).toBe('');
  });

  it('无元数据时仍返回名称/数量（降级）', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'C2', name: '拉克丝' }));
    const result = computeBoardSynergies(board, champions, new Map());
    const star = result.find((s) => s.key === 'T_STAR');
    expect(star?.name).toBe('星光');
    expect(star?.count).toBe(1);
    expect(star?.active).toBe(false);
    expect(star?.style).toBe('');
  });

  it('排序：已激活优先，其次数量降序', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'C1', name: '安妮' }));
    board = placeUnit(board, 1, createSimUnit({ key: 'C2', name: '拉克丝' }));
    board = placeUnit(board, 2, createSimUnit({ key: 'C3', name: '盖伦' }));
    const result = computeBoardSynergies(board, champions, meta);
    // active: mage(2), war(1 inactive? war needs 2) ; star count 1 inactive
    expect(result[0]?.key).toBe('T_MAGE');
    expect(result[0]?.active).toBe(true);
    // war count 1 inactive, star count 1 inactive - both inactive
    const inactive = result.filter((s) => !s.active);
    expect(inactive.map((s) => s.key)).toContain('T_WAR');
    expect(inactive.map((s) => s.key)).toContain('T_STAR');
  });

  it('忽略没有英雄定义的棋子（无羁绊可算）', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'UNKNOWN', name: '神秘人' }));
    expect(computeBoardSynergies(board, champions, meta)).toEqual([]);
  });
});

describe('countUniqueUnits', () => {
  it('按 key 去重计数', () => {
    let board = createEmptyBoard();
    board = placeUnit(board, 0, createSimUnit({ key: 'A', name: 'A' }));
    board = placeUnit(board, 1, createSimUnit({ key: 'A', name: 'A' }));
    board = placeUnit(board, 2, createSimUnit({ key: 'B', name: 'B' }));
    expect(countUniqueUnits(board)).toBe(2);
  });
});
