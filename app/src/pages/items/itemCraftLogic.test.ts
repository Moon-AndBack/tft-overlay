import { describe, expect, it } from 'vitest';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  buildCompIndex,
  buildGuideModel,
  canCraftFromCounts,
  categoryLabel,
  craftableFromCounts,
  createEmptyGuideModel,
  filterItemsByName,
  finishedItemsOf,
  groupItemsByCategory,
  isCraftableItem,
  itemNeedCounts,
  itemsUsingComponent,
  normCategory,
  pickPairMatches,
} from './itemCraftLogic';
import { makeComponent, makeGuideResponse, makeItem, makeRef } from './__tests__/fixtures';

const SWORD = makeComponent('C_Sword', '大剑');
const ROD = makeComponent('C_Rod', '大棒');
const ARMOR = makeComponent('C_Armor', '锁子甲');
const COMPONENTS = [SWORD, ROD, ARMOR];

function refOf(item: { key: string; name: string }) {
  return makeRef(item.key, item.name);
}

describe('类别规范化与标签', () => {
  it('normCategory / categoryLabel：trim、空值回退 misc、未知类别回退原始 key', () => {
    expect(normCategory(' core ')).toBe('core');
    expect(normCategory('')).toBe('misc');
    expect(normCategory('   ')).toBe('misc');
    expect(normCategory(null)).toBe('misc');
    expect(normCategory(123)).toBe('123');
    expect(categoryLabel('component')).toBe('基础装备');
    expect(categoryLabel('support')).toBe('辅助装备');
    expect(categoryLabel('mystery')).toBe('mystery');
    expect(categoryLabel('')).toBe('其他');
    expect(CATEGORY_ORDER).toEqual([
      'component',
      'core',
      'radiant',
      'artifact',
      'emblem',
      'support',
      'synergy',
      'misc',
    ]);
    expect(CATEGORY_LABELS.radiant).toBe('光明装备');
    expect(CATEGORY_LABELS.artifact).toBe('神器');
    expect(CATEGORY_LABELS.emblem).toBe('纹章');
    expect(CATEGORY_LABELS.synergy).toBe('羁绊装备');
  });
});

describe('buildCompIndex / isCraftableItem / finishedItemsOf', () => {
  it('buildCompIndex 忽略非法项且同 key 保留首个', () => {
    const first = makeComponent('C_A', '甲');
    const second = makeComponent('C_A', '甲2');
    const index = buildCompIndex([null, undefined, makeItem({ key: '' }), first, second]);
    expect(index.size).toBe(1);
    expect(index.get('C_A')).toBe(first);
    expect(buildCompIndex(null).size).toBe(0);
  });

  it('isCraftableItem：基础件 / 不可合成 / 无配方 / 配方未解析 / 空索引 均不可合成', () => {
    const index = buildCompIndex(COMPONENTS);
    const ok = makeItem({ key: 'F_Ok', components: [refOf(SWORD), refOf(ROD)] });
    const withNullRef = makeItem({ key: 'F_Dirty', components: [refOf(SWORD), makeRef('', '')] });
    expect(isCraftableItem(ok, index)).toBe(true);
    expect(isCraftableItem(SWORD, index)).toBe(false);
    expect(isCraftableItem(makeItem({ key: 'F_Unc', isUncraftable: true, components: [refOf(SWORD)] }), index)).toBe(false);
    expect(isCraftableItem(makeItem({ key: 'F_No', components: [] }), index)).toBe(false);
    expect(isCraftableItem(makeItem({ key: 'F_Miss', components: [makeRef('C_None', '未知')] }), index)).toBe(false);
    expect(isCraftableItem(ok, new Map())).toBe(false);
    expect(isCraftableItem(ok, null)).toBe(false);
    expect(isCraftableItem(null, index)).toBe(false);
    expect(isCraftableItem(withNullRef, index)).toBe(false);
    // 未知类别但配方有效仍可合成
    expect(isCraftableItem(makeItem({ key: 'F_Weird', category: 'weird', components: [refOf(SWORD)] }), index)).toBe(true);
  });

  it('finishedItemsOf 去重、跳过无效与 null 项', () => {
    const index = buildCompIndex(COMPONENTS);
    const a = makeItem({ key: 'F_A', components: [refOf(SWORD), refOf(ROD)] });
    const aDup = makeItem({ key: 'F_A', name: '重复', components: [refOf(SWORD)] });
    const b = makeItem({ key: 'F_B', category: 'artifact', components: [refOf(ARMOR)] });
    const unc = makeItem({ key: 'F_Unc', isUncraftable: true, components: [refOf(ARMOR)] });
    const list = finishedItemsOf([null, SWORD, a, aDup, unc, b, undefined], index);
    expect(list.map((it) => it.key)).toEqual(['F_A', 'F_B']);
    expect(list[0]).toBe(a);
    expect(finishedItemsOf(null, index)).toEqual([]);
  });
});

describe('多重集数量规则（重复散件）', () => {
  it('itemNeedCounts 保留重复项计数', () => {
    const ie = makeItem({ key: 'F_IE', components: [refOf(SWORD), refOf(SWORD)] });
    expect(itemNeedCounts(ie)).toEqual({ C_Sword: 2 });
    expect(itemNeedCounts({ components: [refOf(SWORD), refOf(ROD)] })).toEqual({ C_Rod: 1, C_Sword: 1 });
    expect(itemNeedCounts(null)).toEqual({});
    const dirty = makeItem({ key: 'F_D', components: [makeRef('', ''), refOf(ROD)] });
    expect(itemNeedCounts(dirty)).toEqual({ C_Rod: 1 });
  });

  it('canCraftFromCounts：双同散件需数量 2，数量不足不命中', () => {
    const ie = makeItem({ key: 'F_IE', components: [refOf(SWORD), refOf(SWORD)] });
    expect(canCraftFromCounts(ie, { C_Sword: 2 })).toBe(true);
    expect(canCraftFromCounts(ie, { C_Sword: 1, C_Rod: 5 })).toBe(false);
    expect(canCraftFromCounts(ie, { C_Sword: 3 })).toBe(true);
    expect(canCraftFromCounts(ie, null)).toBe(false);
    expect(canCraftFromCounts(makeItem({ key: 'F_U', isUncraftable: true, components: [refOf(SWORD)] }), { C_Sword: 1 })).toBe(false);
    expect(canCraftFromCounts(makeItem({ key: 'F_E', components: [] }), { C_Sword: 1 })).toBe(false);
    expect(canCraftFromCounts({ components: [refOf(SWORD)] }, { C_Sword: 1 })).toBe(true);
  });

  it('craftableFromCounts：空/全 0 计数返回 []，否则筛选可合成项', () => {
    const ie = makeItem({ key: 'F_IE', components: [refOf(SWORD), refOf(SWORD)] });
    const gun = makeItem({ key: 'F_Gun', components: [refOf(SWORD), refOf(ROD)] });
    const rab = makeItem({ key: 'F_Rab', components: [refOf(ROD), refOf(ROD)] });
    const finished = [ie, gun, rab];
    expect(craftableFromCounts(finished, {})).toEqual([]);
    expect(craftableFromCounts(finished, { C_Sword: 0 })).toEqual([]);
    expect(craftableFromCounts(finished, { C_Sword: 2, C_Rod: 1 }).map((it) => it.key)).toEqual(['F_IE', 'F_Gun']);
    expect(craftableFromCounts(finished, { C_Sword: 1, C_Rod: 1 }).map((it) => it.key)).toEqual(['F_Gun']);
    expect(craftableFromCounts(finished, { C_Sword: 2, C_Rod: 2 }).map((it) => it.key)).toEqual([
      'F_IE',
      'F_Gun',
      'F_Rab',
    ]);
    expect(craftableFromCounts(null, { C_Sword: 1 })).toEqual([]);
  });
});

describe('pickPairMatches / itemsUsingComponent', () => {
  const ie = makeItem({ key: 'F_IE', name: '无尽', components: [refOf(SWORD), refOf(SWORD)] });
  const gun = makeItem({ key: 'F_Gun', name: '枪刃', components: [refOf(SWORD), refOf(ROD)] });
  const gunRev = makeItem({ key: 'F_GunRev', name: '枪刃2', components: [refOf(ROD), refOf(SWORD)] });
  const rab = makeItem({ key: 'F_Rab', name: '帽子', components: [refOf(ROD), refOf(ROD)] });
  const triple = makeItem({ key: 'F_Tri', name: '三件', components: [refOf(SWORD), refOf(SWORD), refOf(SWORD)] });
  const other = makeItem({ key: 'F_Other', name: '其他', components: [refOf(ARMOR), refOf(ARMOR)] });
  const finished = [ie, gun, gunRev, rab, triple, other];

  it('两件不同散件：仅配方多重集完全相等的成装命中', () => {
    expect(pickPairMatches(finished, 'C_Sword', 'C_Rod').map((it) => it.key)).toEqual(['F_Gun', 'F_GunRev']);
    expect(pickPairMatches(finished, 'C_Rod', 'C_Sword').map((it) => it.key)).toEqual(['F_Gun', 'F_GunRev']);
    expect(pickPairMatches(finished, 'C_Sword', 'C_Armor')).toEqual([]);
  });

  it('两件相同散件：命中双同散件配方（数量 2），三件配方与其它散件不命中', () => {
    expect(pickPairMatches(finished, 'C_Sword', 'C_Sword').map((it) => it.key)).toEqual(['F_IE']);
    expect(pickPairMatches(finished, 'C_Rod', 'C_Rod').map((it) => it.key)).toEqual(['F_Rab']);
    expect(pickPairMatches(finished, 'C_Sword', 'C_Sword').some((it) => it.key === 'F_Tri')).toBe(false);
  });

  it('缺 key / 空数组边界', () => {
    expect(pickPairMatches(finished, '', 'C_Sword')).toEqual([]);
    expect(pickPairMatches(finished, 'C_Sword', null)).toEqual([]);
    expect(pickPairMatches(null, 'C_Sword', 'C_Rod')).toEqual([]);
  });

  it('itemsUsingComponent：含任一散件的成装列表（重复散件不重复计入）', () => {
    expect(itemsUsingComponent(finished, 'C_Sword').map((it) => it.key)).toEqual(['F_IE', 'F_Gun', 'F_GunRev', 'F_Tri']);
    expect(itemsUsingComponent(finished, 'C_Armor').map((it) => it.key)).toEqual(['F_Other']);
    expect(itemsUsingComponent(finished, '')).toEqual([]);
    expect(itemsUsingComponent(null, 'C_Sword')).toEqual([]);
  });
});

describe('搜索与类别分组', () => {
  it('filterItemsByName：空查询返回全部、trim + 忽略大小写子串匹配、跳过 null', () => {
    const items = [
      makeItem({ key: 'A', name: '无尽之刃' }),
      makeItem({ key: 'B', name: 'Infinity Edge' }),
      null,
      makeItem({ key: 'C', name: '' }),
    ];
    expect(filterItemsByName(items, '').map((it) => (it ? it.key : null))).toEqual([
      'A',
      'B',
      null,
      'C',
    ]);
    expect(filterItemsByName(items, '  infinity ').map((it) => (it ? it.key : null))).toEqual(['B']);
    expect(filterItemsByName(items, '之刃').map((it) => (it ? it.key : null))).toEqual(['A']);
    expect(filterItemsByName(items, '不存在')).toEqual([]);
    expect(filterItemsByName(null, 'x')).toEqual([]);
  });

  it('groupItemsByCategory：固定 8 类顺序、跳过空组、未知类别追加末尾、mixed/misc 兜底', () => {
    const items = [
      makeItem({ key: 'U1', category: 'weird' }),
      makeItem({ key: 'C1', category: 'core' }),
      makeItem({ key: 'M1', category: '' }),
      makeItem({ key: 'S1', category: 'component' }),
      makeItem({ key: 'A1', category: 'artifact' }),
      makeItem({ key: 'U2', category: 'weird' }),
      null,
    ];
    const groups = groupItemsByCategory(items);
    expect(groups.map((g) => g.key)).toEqual(['component', 'core', 'artifact', 'misc', 'weird']);
    expect(groups.map((g) => g.label)).toEqual(['基础装备', '成装', '神器', '其他', 'weird']);
    expect(groups.find((g) => g.key === 'artifact')?.items).toHaveLength(1);
    expect(groups.find((g) => g.key === 'weird')?.items.map((it) => it.key)).toEqual(['U1', 'U2']);
    expect(groups.find((g) => g.key === 'misc')?.items.map((it) => it.key)).toEqual(['M1']);
    expect(groupItemsByCategory(null)).toEqual([]);
  });
});

describe('buildGuideModel（applyItemsResponse 数据归一化）', () => {
  it('null 返回空模型；正常响应派生 components / compIndex / finished / itemByKey / meta / cache', () => {
    expect(buildGuideModel(null)).toEqual(createEmptyGuideModel());
    const items = [
      SWORD,
      ROD,
      makeItem({ key: 'F_Ok', name: '成装', components: [refOf(SWORD), refOf(ROD)] }),
      makeItem({ key: 'F_Unc', isUncraftable: true, components: [refOf(SWORD)] }),
    ];
    const model = buildGuideModel(makeGuideResponse({ items }));
    expect(model.items).toHaveLength(4);
    expect(model.components.map((c) => c.key)).toEqual(['C_Sword', 'C_Rod']);
    expect(model.compIndex.get('C_Sword')?.name).toBe('大剑');
    expect(model.finished.map((it) => it.key)).toEqual(['F_Ok']);
    expect(model.itemByKey.get('F_Ok')?.name).toBe('成装');
    expect(model.itemByKey.get('C_Sword')?.name).toBe('大剑');
    expect(model.meta?.version).toBe('19.2');
    expect(model.cache?.fromCache).toBe(false);
  });

  it('components 为空时回退取 items 中 component 并去重；items 同 key 覆盖 components 映射', () => {
    const dupA = makeComponent('C_A', '甲1');
    const dupB = makeComponent('C_A', '甲2');
    const otherItem = makeItem({ key: 'C_B', name: '成装覆盖', category: 'component' });
    const raw = makeGuideResponse({ items: [dupA, dupB, otherItem], components: [] });
    const model = buildGuideModel(raw);
    expect(model.components.map((c) => c.name)).toEqual(['甲1', '成装覆盖']);
    expect(model.compIndex.get('C_A')).toBe(dupA);

    const comp = makeComponent('X', '散件');
    const overwritten = makeItem({ key: 'X', name: '被 items 覆盖', category: 'misc' });
    const model2 = buildGuideModel(makeGuideResponse({ items: [overwritten], components: [comp] }));
    expect(model2.components.map((c) => c.key)).toEqual(['X']);
    expect(model2.itemByKey.get('X')?.name).toBe('被 items 覆盖');
  });
});
