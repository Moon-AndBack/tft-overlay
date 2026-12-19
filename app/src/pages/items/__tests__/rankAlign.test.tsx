import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemStatsResponse } from '../../../types';
import { itemDetail, itemStats, itemsGuide } from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { chooseOption, selectOptions, selectTrigger, selectValue } from '../../../test/select';
import { q, qa, renderItemsPage } from './helpers';
import {
  makeItemDetailResponse,
  makeStandardGuide,
  makeStat,
  makeStatsResponse,
} from './fixtures';

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>();
  return {
    ...actual,
    itemsGuide: vi.fn(),
    itemStats: vi.fn(),
    itemDetail: vi.fn(),
  };
});

const itemsGuideMock = vi.mocked(itemsGuide);
const itemStatsMock = vi.mocked(itemStats);
const itemDetailMock = vi.mocked(itemDetail);

const TIER_PAIRS: Array<[string, string]> = [
  ['ALL', '全部段位'],
  ['CHALLENGER', '王者'],
  ['GRANDMASTER+', '宗师+'],
  ['GRANDMASTER', '宗师'],
  ['MASTER+', '大师+'],
  ['MASTER', '大师'],
  ['DIAMOND+', '钻石+'],
  ['DIAMOND', '钻石'],
  ['EMERALD+', '翡翠+'],
  ['EMERALD', '翡翠'],
];

function setup(guide = makeStandardGuide(), stats?: ItemStatsResponse) {
  itemsGuideMock.mockResolvedValue(guide.response);
  itemStatsMock.mockResolvedValue(stats ?? makeStatsResponse([]));
  itemDetailMock.mockResolvedValue(makeItemDetailResponse());
  return guide;
}

function rankRows(container: HTMLElement): HTMLElement[] {
  return qa(container, '.item-rank-row');
}

function rankNames(container: HTMLElement): string[] {
  return qa(container, '.item-rank-row .item-rank-name').map((el) => el.textContent ?? '');
}

function tabTexts(container: HTMLElement): string[] {
  return qa(container, '.items-rank-tabs .segment').map((el) => el.textContent ?? '');
}

async function openRank() {
  const utils = renderItemsPage();
  await screen.findByText('合成速查');
  fireEvent.click(screen.getByRole('tab', { name: '排行' }));
  await screen.findByRole('tab', { name: /成装/ });
  return utils;
}

beforeEach(() => {
  dataCache.clearCache();
  itemsGuideMock.mockReset();
  itemStatsMock.mockReset();
  itemDetailMock.mockReset();
});

describe('装备排行对齐：4 分类（默认 core）', () => {
  it('tabs 顺序/计数/默认选中 core；非排行类别不展示；空分类给空态', async () => {
    const stats = makeStatsResponse(
      [
        makeStat({ key: 'C_Sword', name: '暴风大剑', category: 'component', avgPlacement: 4.0, totalCount: 2000 }),
        makeStat({ key: 'F_IE', name: '无尽之刃', category: 'core', avgPlacement: 4.1, totalCount: 1500 }),
        makeStat({ key: 'F_Gun', name: '海克斯枪刃', category: 'core', avgPlacement: 3.2, totalCount: 1000 }),
        makeStat({ key: 'F_Art', name: '收集者', category: 'artifact', avgPlacement: 4.0, totalCount: 1200 }),
        makeStat({ key: 'F_Rad', name: '黎明核心', category: 'radiant', avgPlacement: 4.2, totalCount: 1100 }),
        makeStat({ key: 'F_Weird', name: '神秘装备', category: 'weird', avgPlacement: 4.0, totalCount: 5000 }),
      ],
      { meta: { version: '19.2', region: 'global', tier: 'ALL', season: 19 } },
    );
    setup(makeStandardGuide(), stats);
    const { container } = await openRank();

    expect(tabTexts(container)).toEqual(['成装2', '神器1', '光明装备1', '纹章0']);
    const tabs = qa(container, '.items-rank-tabs .segment');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(rankNames(container)).toEqual(['海克斯枪刃', '无尽之刃']);

    // 基础装备 / 未知类别不属于 4 个排行分类，不显示对应 tab
    expect(screen.queryByRole('tab', { name: /基础装备/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /其他装备/ })).toBeNull();

    // 神器：正常展示
    fireEvent.click(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(rankNames(container)).toEqual(['收集者']);

    // 空分类（纹章）
    fireEvent.click(screen.getByRole('tab', { name: /纹章/ }));
    await screen.findByText('该分类暂无排行数据');
    expect(
      screen.getByText('op.gg 当前分类「纹章」暂无统计条目，可切换其它分类查看。'),
    ).toBeInTheDocument();
  });
});

describe('装备排行对齐：排序字段 / 升降序 / 并列 / 低样本', () => {
  it('默认 avgPlacement 升序；切换字段取默认方向；同字段再点或点方向按钮切换升降序；低样本始终排最后', async () => {
    const stats = makeStatsResponse(
      [
        makeStat({ key: 'Jia', name: '甲', category: 'core', avgPlacement: 4.0, winRate: 0.25, top4Rate: 0.5, totalCount: 2000 }),
        makeStat({ key: 'Yi', name: '乙', category: 'core', avgPlacement: 3.5, winRate: 0.2, top4Rate: 0.45, totalCount: 1500 }),
        makeStat({ key: 'Bing', name: '丙', category: 'core', avgPlacement: 3.5, winRate: 0.2, top4Rate: 0.48, totalCount: 3000 }),
        makeStat({ key: 'Ding', name: '丁', category: 'core', avgPlacement: 4.5, winRate: 0.18, top4Rate: 0.52, totalCount: 1000 }),
        makeStat({ key: 'Low', name: '低', category: 'core', avgPlacement: 2.0, winRate: 0.99, top4Rate: 0.99, totalCount: 999 }),
      ],
      { meta: { version: '19.2', region: 'global', tier: 'ALL', season: 19 } },
    );
    setup(makeStandardGuide(), stats);
    const { container } = await openRank();

    // 默认：平均名次升序（3.5 并列：totalCount 3000 的丙在 1500 的乙之前；低样本虽 avg=2.0 也排最后）
    expect(rankNames(container)).toEqual(['丙', '乙', '甲', '丁', '低']);
    const lowRow = rankRows(container)[4];
    expect(lowRow).toHaveClass('is-low-sample');
    expect(lowRow.querySelector('.item-rank-no')).toBeNull();
    expect(q(lowRow, '.item-rank-low').textContent).toBe('低样本');
    expect(lowRow).not.toHaveAttribute('data-rank');
    expect(rankRows(container).slice(0, 4).map((row) => q(row, '.item-rank-no').textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);

    const sortGroup = q(container, '.items-rank-sort');
    const btn = (name: string) => within(sortGroup).getByRole('button', { name });
    expect(btn('平均名次')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('平均名次'), '.rank-sort-arrow').textContent).toBe('↑');
    expect(btn('胜率')).toHaveAttribute('aria-pressed', 'false');
    expect(q(sortGroup, '.rank-sort-dir')).toHaveTextContent('↑ 升序');

    // 切到胜率：默认降序（A 0.25 → 丙/乙 0.20 按 totalCount 降序 → 丁 0.18）
    fireEvent.click(btn('胜率'));
    expect(btn('胜率')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('胜率'), '.rank-sort-arrow').textContent).toBe('↓');
    expect(btn('平均名次')).toHaveAttribute('aria-pressed', 'false');
    expect(btn('平均名次').querySelector('.rank-sort-arrow')).toBeNull();
    expect(rankNames(container)).toEqual(['甲', '丙', '乙', '丁', '低']);
    expect(q(container, '.items-rank-tabs .segment.is-active')).toHaveAttribute(
      'title',
      '成装排行（按胜率降序）',
    );
    expect(q(sortGroup, '.rank-sort-dir')).toHaveTextContent('↓ 降序');

    // 再点同字段 → 切换升序；并列仍 totalCount 降序（丙在乙前）
    fireEvent.click(btn('胜率'));
    expect(btn('胜率')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('胜率'), '.rank-sort-arrow').textContent).toBe('↑');
    expect(rankNames(container)).toEqual(['丁', '丙', '乙', '甲', '低']);
    expect(rankRows(container)[4]).toHaveClass('is-low-sample');

    // 切到前四率：默认降序
    fireEvent.click(btn('前四率'));
    expect(btn('前四率')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('前四率'), '.rank-sort-arrow').textContent).toBe('↓');
    expect(rankNames(container)).toEqual(['丁', '甲', '丙', '乙', '低']);

    // 切到场次：默认降序；方向按钮切换为升序
    fireEvent.click(btn('场次'));
    expect(btn('场次')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('场次'), '.rank-sort-arrow').textContent).toBe('↓');
    expect(rankNames(container)).toEqual(['丙', '甲', '乙', '丁', '低']);
    expect(screen.getByRole('button', { name: '当前降序，切换为升序' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '当前降序，切换为升序' }));
    expect(btn('场次')).toHaveAttribute('aria-pressed', 'true');
    expect(q(btn('场次'), '.rank-sort-arrow').textContent).toBe('↑');
    expect(rankNames(container)).toEqual(['丁', '乙', '甲', '丙', '低']);
    expect(screen.getByRole('button', { name: '当前升序，切换为降序' })).toBeInTheDocument();
    // 低样本行始终最后且无排名序号
    expect(rankRows(container)[4]).toHaveClass('is-low-sample');
    expect(rankRows(container)[4].querySelector('.item-rank-no')).toBeNull();
  });
});

describe('装备页段位下拉：默认 ALL / 10 档中文 / 数据接线', () => {
  it('默认全部段位且 10 档中文；图鉴模式切段位不请求 stats；排行按本页 tier 请求，段位下拉跟随本页 tier', async () => {
    // 响应 meta.tier 故意保持 PLATINUM+，验证展示取本页 tier 而非响应回显
    const stats = makeStatsResponse(
      [
        makeStat({ key: 'F_IE', name: '无尽之刃', category: 'core', avgPlacement: 4.1, totalCount: 1200 }),
        makeStat({ key: 'F_Gun', name: '海克斯枪刃', category: 'core', avgPlacement: 3.2, totalCount: 1500 }),
      ],
      { meta: { version: '19.2', region: 'global', tier: 'PLATINUM+', season: 19 } },
    );
    setup(makeStandardGuide(), stats);
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');

    const select = selectTrigger('段位');
    expect(select).toHaveClass('select', 'select-trigger');
    expect(select).toHaveAttribute('title', '段位');
    expect(selectValue('段位')).toBe('ALL');
    expect(select.closest('.filter-field')).not.toBeNull();
    expect(select.closest('.items-toolbar-row')).not.toBeNull();
    expect(qa(container, '.items-toolbar label')).toHaveLength(0);
    expect(selectOptions('段位').map((o) => [o.value, o.label])).toEqual(TIER_PAIRS);
    // 图鉴模式不预取 stats；此时切段位也不请求
    expect(itemStatsMock).not.toHaveBeenCalled();
    chooseOption('段位', '大师');
    expect(selectValue('段位')).toBe('MASTER');
    expect(itemStatsMock).not.toHaveBeenCalled();

    // 切到排行：用本页当前 tier=MASTER 请求 stats，region 取全局快照 global
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(itemStatsMock).toHaveBeenCalledTimes(1);
    expect(itemStatsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'MASTER' });
    expect(q(container, '.overview-line')).toHaveTextContent('排行共 2 件装备');

    // 排行模式下切段位：重新按新 tier 请求（钻石）
    chooseOption('段位', '钻石');
    await waitFor(() =>
      expect(itemStatsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'DIAMOND' }),
    );
    expect(selectValue('段位')).toBe('DIAMOND');

    // 再切 GRANDMASTER+（宗师+）
    chooseOption('段位', '宗师+');
    await waitFor(() =>
      expect(itemStatsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'GRANDMASTER+' }),
    );
  });

  it('详情请求使用本页 tier（默认 ALL；切段位后带新 tier），region 仍取全局快照', async () => {
    const stats = makeStatsResponse(
      [
        makeStat({ key: 'F_IE', name: '无尽之刃', category: 'core', avgPlacement: 4.1, totalCount: 1200 }),
        makeStat({ key: 'F_Gun', name: '海克斯枪刃', category: 'core', avgPlacement: 3.2, totalCount: 1500 }),
      ],
      { meta: { version: '19.2', region: 'global', tier: 'ALL', season: 19 } },
    );
    setup(makeStandardGuide(), stats);
    const { container } = renderItemsPage();
    await screen.findByText('合成速查');

    // 图鉴模式直接点进详情：默认 tier=ALL
    fireEvent.click(screen.getByText('无尽之刃'));
    await screen.findByRole('heading', { level: 2, name: '无尽之刃' });
    await waitFor(() =>
      expect(itemDetailMock).toHaveBeenCalledWith('F_IE', { region: 'global', tier: 'ALL' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '← 返回装备列表' }));
    await screen.findByText('合成速查');

    // 列表中切到 EMERALD（翡翠）后进入排行再进详情：详情带 EMERALD
    chooseOption('段位', '翡翠');
    fireEvent.click(screen.getByRole('tab', { name: '排行' }));
    await screen.findByRole('tab', { name: /成装/ });
    expect(itemStatsMock).toHaveBeenLastCalledWith({ region: 'global', tier: 'EMERALD' });
    const row = rankRows(container).find((el) => q(el, '.item-rank-name').textContent === '无尽之刃');
    expect(row).toBeDefined();
    fireEvent.click(row as HTMLElement);
    await screen.findByRole('heading', { level: 2, name: '无尽之刃' });
    expect(itemDetailMock).toHaveBeenLastCalledWith('F_IE', { region: 'global', tier: 'EMERALD' });
  });
});
