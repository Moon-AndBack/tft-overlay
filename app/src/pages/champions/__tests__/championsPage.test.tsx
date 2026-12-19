import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import type { Champion, ChampionsResponse } from '../../../types';
import { dataCache } from '../../../lib/dataCache';
import { chooseOption, selectValue } from '../../../test/select';
import {
  makeChampion,
  makeChampionListResponse,
  makeCompsResponse,
  makeDetailResponse,
  makeStats,
} from './fixtures';
import { deferred, flushPromises, renderChampionsPage } from './harness';

vi.mock('../../../api', () => ({
  champions: vi.fn(),
  championDetail: vi.fn(),
  comps: vi.fn(),
  compDetail: vi.fn(),
  augments: vi.fn(),
  itemsGuide: vi.fn(),
  itemStats: vi.fn(),
}));

const championsMock = vi.mocked(api.champions);
const championDetailMock = vi.mocked(api.championDetail);
const compsMock = vi.mocked(api.comps);

beforeEach(() => {
  vi.clearAllMocks();
  dataCache.clearCache();
});

function cardNames(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll('.champ-card .champ-name')).map((el) => el.textContent);
}

describe('英雄列表：加载、排序与卡片', () => {
  it('默认按 avgPlacement 排序；卡片费用色头像/解锁角标/羁绊/统计与概览条；写入页面状态', async () => {
    const fiveTraits = [1, 2, 3, 4, 5].map((i) => ({ key: `T${i}`, name: `羁绊${i}` }));
    championsMock.mockResolvedValue(
      makeChampionListResponse([
        makeChampion({
          key: 'A',
          name: '阿狸',
          cost: 3,
          role: 'carry',
          stats: makeStats({ avgPlacement: 4.5, totalCount: 100, top4Rate: 0.48, winRate: 0.11 }),
          traits: fiveTraits,
        }),
        makeChampion({
          key: 'B',
          name: '盖伦',
          cost: 1,
          role: 'tank',
          stats: makeStats({ avgPlacement: 3.9, totalCount: 200, top4Rate: 0.6, winRate: 0.15 }),
          traits: [{ key: 'T9', name: '战士' }],
        }),
        makeChampion({
          key: 'C',
          name: '莫德凯撒',
          cost: 7,
          role: '',
          unlock: ['达成条件甲', '条件乙'],
          stats: makeStats({ avgPlacement: 0, totalCount: 0 }),
          traits: [],
        }),
      ]),
    );
    const { container, box } = renderChampionsPage();

    // loading 态：spinner 文案 + 2 张骨架卡 + 概览隐藏
    expect(screen.getByText('正在加载英雄数据…')).toBeInTheDocument();
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(2);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');

    await screen.findByText('阿狸');
    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    expect(api.championDetail).not.toHaveBeenCalled();

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.champ-card'));
    expect(cards.map((card) => card.getAttribute('data-key'))).toEqual(['B', 'A', 'C']);
    expect(cards.map((card) => card.querySelector('.champ-name')?.textContent)).toEqual([
      '盖伦',
      '阿狸',
      '莫德凯撒',
    ]);

    // 盖伦：1 费 / 坦克 / 3 项统计 / 无解锁
    const garen = cards[0];
    expect(garen).toHaveAttribute('type', 'button');
    expect(garen).toHaveAttribute('aria-label', '盖伦，点击查看详情');
    expect(garen).not.toHaveAttribute('title');
    expect(garen.querySelector('.champ-avatar')).toHaveClass('champ-avatar', 'cost-1');
    expect(garen.querySelector('.unlock-badge')).toBeNull();
    expect(Array.from(garen.querySelectorAll('.champ-card-tags .tag')).map((el) => el.textContent)).toEqual([
      '1 费',
      '前排坦克',
    ]);
    expect(Array.from(garen.querySelectorAll('.champ-card-traits .chip')).map((el) => el.textContent)).toEqual([
      '战士',
    ]);
    const mini = Array.from(garen.querySelectorAll('.champ-mini'));
    expect(mini.map((el) => el.querySelector('.champ-mini-label')?.textContent)).toEqual([
      '名次',
      '前四',
      '吃鸡',
    ]);
    expect(mini.map((el) => el.querySelector('strong')?.textContent)).toEqual(['3.90', '60.00%', '15.00%']);

    // 阿狸：3 费核心输出 / 前 4 羁绊 + 溢出 +1 / 统计
    const ahri = cards[1];
    expect(ahri.querySelector('.champ-avatar')).toHaveClass('cost-3');
    expect(Array.from(ahri.querySelectorAll('.champ-card-tags .tag')).map((el) => el.textContent)).toEqual([
      '3 费',
      '核心输出',
    ]);
    expect(Array.from(ahri.querySelectorAll('.champ-card-traits .chip')).map((el) => el.textContent)).toEqual([
      '羁绊1',
      '羁绊2',
      '羁绊3',
      '羁绊4',
      '+1',
    ]);
    expect(Array.from(ahri.querySelectorAll('.champ-mini strong')).map((el) => el.textContent)).toEqual([
      '4.50',
      '48.00%',
      '11.00%',
    ]);

    // 莫德凯撒：7 费棱彩 / 无职业无统计 / 解锁角标 + title
    const morde = cards[2];
    expect(morde).toHaveAttribute('aria-label', '莫德凯撒，点击查看详情，需解锁');
    expect(morde).toHaveAttribute('title', '解锁条件：达成条件甲；条件乙');
    expect(morde.querySelector('.champ-avatar-wrap')).toHaveAttribute('title', '解锁条件：达成条件甲；条件乙');
    expect(morde.querySelector('.champ-avatar')).toHaveClass('cost-7');
    expect(morde.querySelector('.unlock-badge')).toHaveTextContent('解');
    expect(Array.from(morde.querySelectorAll('.champ-card-tags .tag')).map((el) => el.textContent)).toEqual([
      '7 费',
    ]);
    expect(morde.querySelector('.champ-card-stats')).toBeNull();
    expect(morde.querySelector('.champ-no-stats')).toHaveTextContent('暂无对局统计');

    // 概览条
    const overview = container.querySelector('.comps-overview') as HTMLElement;
    expect(overview).not.toHaveAttribute('hidden');
    expect(overview).toHaveTextContent('共 3 名英雄');
    expect(overview).toHaveTextContent('统计口径：段位 翡翠+ · 区域 全球');
    expect(overview).not.toHaveTextContent('PLATINUM+');
    expect(overview).not.toHaveTextContent('global');
    expect(overview).toHaveTextContent('数据更新于');
    expect(overview.querySelector('.overview-line span[title]')).toHaveAttribute(
      'title',
      '2026-12-17T00:00:00.000Z',
    );
    expect(overview).not.toHaveTextContent('当前为离线缓存回退');
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '显示 3 / 3 名英雄 · 按平均名次排行',
    );

    await flushPromises();
    expect(box.current?.status.loading).toBe(false);
    expect(box.current?.status.error).toBeNull();
    expect(box.current?.status.cache).toEqual({ fromCache: false, cachedAt: null });
    expect(box.current?.status.meta?.updatedAt).toBe('2026-12-17T00:00:00.000Z');
  });

  it('离线缓存回退只标注缓存 tag，不展示错误态', async () => {
    championsMock.mockResolvedValue(
      makeChampionListResponse([makeChampion()], {
        cache: { fromCache: true, cachedAt: '2026-12-16T00:00:00.000Z' },
      }),
    );
    const { container, box } = renderChampionsPage();
    expect(await screen.findByText('当前为离线缓存回退')).toBeInTheDocument();
    expect(screen.getByText('阿狸')).toBeInTheDocument();
    expect(container.querySelector('.state-error')).toBeNull();
    expect(screen.queryByText('加载英雄失败')).toBeNull();
    await flushPromises();
    expect(box.current?.status.error).toBeNull();
    expect(box.current?.status.cache?.fromCache).toBe(true);
  });
});

describe('英雄列表：费用多选 chips', () => {
  const list: Champion[] = [
    makeChampion({ key: 'C1', name: '一费', cost: 1, stats: makeStats({ avgPlacement: 4.0, totalCount: 10 }) }),
    makeChampion({ key: 'C3', name: '三费', cost: 3, stats: makeStats({ avgPlacement: 3.5, totalCount: 10 }) }),
    makeChampion({ key: 'C5', name: '五费', cost: 5, stats: makeStats({ avgPlacement: 4.2, totalCount: 10 }) }),
    makeChampion({ key: 'C7', name: '七费', cost: 7, stats: makeStats({ avgPlacement: 4.3, totalCount: 10 }) }),
  ];

  it('chips 顺序与费用类；五费+ 仅匹配 cost > 5；多选取并集；全部重置', async () => {
    championsMock.mockResolvedValue(makeChampionListResponse(list));
    const { container } = renderChampionsPage();
    await screen.findByText('一费');

    const group = screen.getByRole('group', { name: '费用筛选' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['全部', '1 费', '2 费', '3 费', '4 费', '5 费', '五费+']);
    expect(buttons[0]).toHaveClass('cost-chip', 'is-active');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[1]).toHaveClass('cost-chip', 'cost-1');
    expect(buttons[2]).toHaveClass('cost-chip', 'cost-2');
    expect(buttons[3]).toHaveClass('cost-chip', 'cost-3');
    expect(buttons[4]).toHaveClass('cost-chip', 'cost-4');
    expect(buttons[5]).toHaveClass('cost-chip', 'cost-5');
    expect(buttons[6]).toHaveClass('cost-chip', 'cost-plus');
    expect(buttons[6]).not.toHaveClass('cost-5');
    for (const btn of buttons.slice(1)) expect(btn).toHaveAttribute('aria-pressed', 'false');

    const fivePlus = within(group).getByRole('button', { name: '五费+' });
    const allBtn = within(group).getByRole('button', { name: '全部' });
    const fiveBtn = within(group).getByRole('button', { name: '5 费' });
    const oneBtn = within(group).getByRole('button', { name: '1 费' });
    const threeBtn = within(group).getByRole('button', { name: '3 费' });

    // 五费+：只有 7 费（5 费不匹配）
    fireEvent.click(fivePlus);
    expect(fivePlus).toHaveAttribute('aria-pressed', 'true');
    expect(fivePlus).toHaveClass('is-active');
    expect(allBtn).toHaveAttribute('aria-pressed', 'false');
    expect(allBtn).not.toHaveClass('is-active');
    expect(cardNames(container)).toEqual(['七费']);
    expect(screen.queryByText('五费')).toBeNull();
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '显示 1 / 4 名英雄 · 费用筛选 五费+ · 按平均名次排行',
    );

    // 追加 5 费：并集 = 5 费 + 7 费（按平均名次排序）
    fireEvent.click(fiveBtn);
    expect(fiveBtn).toHaveAttribute('aria-pressed', 'true');
    expect(fiveBtn).toHaveClass('is-active');
    expect(cardNames(container)).toEqual(['五费', '七费']);
    expect(container.querySelector('.list-summary')).toHaveTextContent('费用筛选 5 费 / 五费+');

    // 再点 5 费取消 → 只剩五费+
    fireEvent.click(fiveBtn);
    expect(fiveBtn).toHaveAttribute('aria-pressed', 'false');
    expect(cardNames(container)).toEqual(['七费']);

    // 全部：清空费用筛选，恢复全部并保持名次排序
    fireEvent.click(allBtn);
    expect(allBtn).toHaveAttribute('aria-pressed', 'true');
    expect(allBtn).toHaveClass('is-active');
    expect(cardNames(container)).toEqual(['三费', '一费', '五费', '七费']);
    expect(container.querySelector('.list-summary')).toHaveTextContent(
      '显示 4 / 4 名英雄 · 按平均名次排行',
    );
    expect(container.querySelector('.list-summary')).not.toHaveTextContent('费用筛选');

    // 多选 1 费 + 3 费：并集，摘要费用按费用升序
    fireEvent.click(oneBtn);
    fireEvent.click(threeBtn);
    expect(oneBtn).toHaveAttribute('aria-pressed', 'true');
    expect(threeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(cardNames(container)).toEqual(['三费', '一费']);
    expect(container.querySelector('.list-summary')).toHaveTextContent('费用筛选 1 费 / 3 费');
  });
});

describe('英雄列表：搜索防抖与清空', () => {
  it('输入即时回显、140ms 后才过滤（名称/羁绊）；清空搜索/清空筛选立即生效', async () => {
    championsMock.mockResolvedValue(
      makeChampionListResponse([
        makeChampion({
          key: 'A',
          name: '阿狸',
          cost: 3,
          traits: [{ key: 'T1', name: '法师' }],
          stats: makeStats({ avgPlacement: 4.0, totalCount: 10 }),
        }),
        makeChampion({
          key: 'B',
          name: '盖伦',
          cost: 1,
          traits: [{ key: 'T2', name: '战士' }],
          stats: makeStats({ avgPlacement: 4.5, totalCount: 10 }),
        }),
      ]),
    );
    const { container } = renderChampionsPage();
    await screen.findByText('阿狸');

    vi.useFakeTimers();
    try {
      const input = screen.getByRole('searchbox', { name: '搜索英雄' });
      fireEvent.change(input, { target: { value: '盖' } });
      // 输入值/清除按钮即时更新；列表尚未过滤
      expect(input).toHaveValue('盖');
      expect(screen.getByRole('button', { name: '清空搜索' })).toBeInTheDocument();
      expect(screen.getByText('阿狸')).toBeInTheDocument();
      expect(container.querySelector('.list-summary')).toHaveTextContent('显示 2 / 2 名英雄 · 按平均名次排行');

      act(() => {
        vi.advanceTimersByTime(139);
      });
      expect(screen.getByText('阿狸')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.queryByText('阿狸')).toBeNull();
      expect(screen.getByText('盖伦')).toBeInTheDocument();
      expect(container.querySelector('.list-summary')).toHaveTextContent(
        '显示 1 / 2 名英雄 · 关键词「盖」 · 按平均名次排行',
      );

      // 按羁绊搜索
      fireEvent.change(input, { target: { value: '法师' } });
      act(() => {
        vi.advanceTimersByTime(140);
      });
      expect(screen.getByText('阿狸')).toBeInTheDocument();
      expect(screen.queryByText('盖伦')).toBeNull();
      expect(container.querySelector('.list-summary')).toHaveTextContent('关键词「法师」');

      // 清空搜索：立即恢复（无 140ms 等待），输入框聚焦
      fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
      expect(input).toHaveValue('');
      expect(input).toHaveFocus();
      expect(screen.queryByRole('button', { name: '清空搜索' })).toBeNull();
      expect(screen.getByText('阿狸')).toBeInTheDocument();
      expect(screen.getByText('盖伦')).toBeInTheDocument();
      expect(container.querySelector('.list-summary')).toHaveTextContent('显示 2 / 2 名英雄 · 按平均名次排行');

      // 费用 + 搜索无结果 → 空态 → 清空筛选
      fireEvent.click(screen.getByRole('button', { name: '5 费' }));
      fireEvent.change(input, { target: { value: '不存在' } });
      act(() => {
        vi.advanceTimersByTime(140);
      });
      expect(screen.getByText('没有匹配的英雄')).toBeInTheDocument();
      expect(screen.getByText('当前搜索与费用筛选组合下没有结果，试试清空筛选条件。')).toBeInTheDocument();
      expect(container.querySelector('.list-summary')).toHaveTextContent(
        '显示 0 / 2 名英雄 · 关键词「不存在」 · 费用筛选 5 费 · 按平均名次排行',
      );
      fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
      expect(input).toHaveValue('');
      expect(screen.getByText('阿狸')).toBeInTheDocument();
      expect(screen.getByText('盖伦')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '全部' })).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelector('.list-summary')).toHaveTextContent('显示 2 / 2 名英雄 · 按平均名次排行');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('英雄列表：三态与刷新', () => {
  it('加载中保持 loading；卸载后迟到的响应不会报错', async () => {
    const pending = deferred<ChampionsResponse>();
    championsMock.mockReturnValue(pending.promise);
    const { container, unmount } = renderChampionsPage();
    expect(screen.getByText('正在加载英雄数据…')).toBeInTheDocument();
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(2);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
    unmount();
    await act(async () => {
      pending.resolve(makeChampionListResponse([]));
      await Promise.resolve();
    });
  });

  it('加载失败显示错误文案与重试按钮，重试成功后恢复列表并更新状态', async () => {
    championsMock
      .mockRejectedValueOnce(new Error('网络炸了'))
      .mockResolvedValueOnce(makeChampionListResponse([makeChampion({ name: '阿狸' })]));
    const { box } = renderChampionsPage();
    expect(await screen.findByText('加载英雄失败')).toBeInTheDocument();
    expect(screen.getByText('网络炸了')).toBeInTheDocument();
    expect(screen.getByText('加载英雄失败：网络炸了')).toBeInTheDocument();
    await flushPromises();
    expect(box.current?.status.error).toBe('网络炸了');
    expect(box.current?.status.loading).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('阿狸')).toBeInTheDocument();
    expect(championsMock).toHaveBeenCalledTimes(2);
    await flushPromises();
    expect(box.current?.status.error).toBeNull();
    expect(box.current?.status.loading).toBe(false);
  });

  it('暂无英雄数据空态（含概览 0 名）与重新加载', async () => {
    championsMock
      .mockResolvedValueOnce(makeChampionListResponse([]))
      .mockResolvedValueOnce(makeChampionListResponse([makeChampion({ name: '阿狸' })]));
    const { container } = renderChampionsPage();
    expect(await screen.findByText('暂无英雄数据')).toBeInTheDocument();
    expect(screen.getByText('op.gg 未返回英雄列表，可稍后点击刷新重试。')).toBeInTheDocument();
    expect(container.querySelector('.comps-overview')).toHaveTextContent('共 0 名英雄');
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    expect(await screen.findByText('阿狸')).toBeInTheDocument();
    expect(championsMock).toHaveBeenCalledTimes(2);
  });

  it('注册页面刷新：列表视图重新拉取 champions 并更新展示', async () => {
    championsMock
      .mockResolvedValueOnce(makeChampionListResponse([makeChampion({ key: 'A', name: '阿狸' })]))
      .mockResolvedValueOnce(
        makeChampionListResponse([makeChampion({ key: 'A', name: '阿狸' }), makeChampion({ key: 'B', name: '盖伦' })]),
      );
    const { box } = renderChampionsPage();
    await screen.findByText('阿狸');
    expect(championsMock).toHaveBeenCalledTimes(1);
    expect(typeof box.current?.refreshCurrent).toBe('function');

    await act(async () => {
      await box.current!.refreshCurrent();
    });
    expect(championsMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('盖伦')).toBeInTheDocument();
    expect(box.current?.status.loading).toBe(false);
    expect(box.current?.status.error).toBeNull();
  });
});

describe('英雄页段位口径：列表按 region，详情默认 ALL 可切换', () => {
  it('挂载只请求 champions({region})；详情默认 tier=ALL；切段位重请求详情并写对应 tier 缓存', async () => {
    const champ = makeChampion({ key: 'A', name: '阿狸' });
    championsMock.mockResolvedValue(makeChampionListResponse([champ]));
    championDetailMock.mockResolvedValue(makeDetailResponse(champ));
    compsMock.mockResolvedValue(makeCompsResponse([]));
    renderChampionsPage();
    await screen.findByText('阿狸');
    expect(championsMock).toHaveBeenCalledWith({ region: 'global' });
    expect(championsMock).toHaveBeenCalledTimes(1);
    expect(championDetailMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '阿狸，点击查看详情' }));
    await screen.findByRole('tab', { name: '出装排行' });
    expect(championDetailMock).toHaveBeenCalledWith('A', { region: 'global', tier: 'ALL' });
    expect(compsMock).toHaveBeenCalledWith({ region: 'global', tier: 'EMERALD+', window: '72' });
    expect(selectValue('段位')).toBe('ALL');

    chooseOption('段位', '大师');
    await waitFor(() => expect(championDetailMock).toHaveBeenCalledWith('A', { region: 'global', tier: 'MASTER' }));
    expect(championDetailMock).toHaveBeenCalledTimes(2);
    expect(compsMock).toHaveBeenCalledTimes(1);
    expect(dataCache.getChampionDetail('global', 'ALL', 'A')).not.toBeNull();
    expect(dataCache.getChampionDetail('global', 'MASTER', 'A')).not.toBeNull();
    expect(championsMock).toHaveBeenCalledTimes(1);
  });
});
