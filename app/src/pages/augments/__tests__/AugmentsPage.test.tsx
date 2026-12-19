import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../../api';
import { dataCache } from '../../../lib/dataCache';
import { formatDateTime } from '../../../lib/format';
import { chooseOption, selectOptions, selectValue } from '../../../test/select';
import { ShellProvider, useShell } from '../../../state/shell/ShellProvider';
import { ToastProvider } from '../../../state/toast/ToastProvider';
import type { Augment, AugmentsResponse, CacheInfo, SimpleMeta } from '../../../types';
import { AugmentsPage } from '../AugmentsPage';

vi.mock('../../../api', () => ({
  comps: vi.fn(),
  compDetail: vi.fn(),
  champions: vi.fn(),
  championDetail: vi.fn(),
  augments: vi.fn(),
  itemsGuide: vi.fn(),
  itemStats: vi.fn(),
}));

const augmentsMock = vi.mocked(api.augments);

const META: SimpleMeta = { patch: '15.1', version: '19.2', updatedAt: '2026-12-17T08:00:00.000Z' };
const CACHE: CacheInfo = { fromCache: false, cachedAt: '2026-12-17T08:00:00.000Z' };

function makeAug(overrides: Partial<Augment> = {}): Augment {
  return {
    key: 'aug-1',
    name: '测试符文',
    description: '测试描述',
    imageUrl: 'https://example.com/aug.png',
    rarity: 'gold',
    opTier: 'A',
    ...overrides,
  };
}

const AUGMENTS: Augment[] = [
  makeAug({
    key: 'op-1',
    name: '法术风暴',
    opTier: 'OP',
    rarity: 'gold',
    description: '获得 %i:scaleAP% 法强加成效果',
  }),
  makeAug({
    key: 's-1',
    name: '钢铁壁垒',
    opTier: 'S',
    rarity: 'silver',
    description: '获得护甲',
    imageUrl: '',
  }),
  makeAug({
    key: 'a-1',
    name: '棱彩之力',
    opTier: 'A',
    rarity: 'prismatic',
    description: '第一行\n第二行 %i:star% 与 %i:unknownIcon% 效果',
  }),
];

function makeResponse(
  augments: Augment[] = AUGMENTS,
  overrides: Partial<Omit<AugmentsResponse, 'augments'>> = {},
): AugmentsResponse {
  return { augments, meta: META, cache: CACHE, ...overrides };
}

function json<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function Probe() {
  const shell = useShell();
  return (
    <div
      data-testid="probe"
      data-loading={String(shell.status.loading)}
      data-error={shell.status.error ?? ''}
      data-version={shell.status.meta?.version ?? ''}
    >
      <button
        type="button"
        onClick={() => {
          void shell.refreshCurrent();
        }}
      >
        触发刷新
      </button>
    </div>
  );
}

function renderPage(withProbe = false) {
  return render(
    <ToastProvider>
      <ShellProvider>
        <AugmentsPage />
        {withProbe ? <Probe /> : null}
      </ShellProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  dataCache.clearCache();
});

describe('AugmentsPage', () => {
  it('工具栏说明/筛选选项/loading 骨架；完成后分组、卡片、描述清洗、概览与状态上报', async () => {
    const pending = deferred<AugmentsResponse>();
    augmentsMock.mockReturnValueOnce(pending.promise);
    const { container } = renderPage(true);

    const note = screen.getByRole('note');
    expect(note).toHaveClass('aug-notice');
    expect(note).toHaveTextContent('OP.GG 编辑评级，无胜率/选择率数据');
    expect(note).toHaveTextContent('不代表实际胜率或选取率');

    const labels = Array.from(container.querySelectorAll('.aug-filter-bar .filter-field label')).map(
      (el) => el.textContent,
    );
    expect(labels).toEqual(['评级', '稀有度']);
    expect(selectValue('按评级筛选')).toBe('all');
    expect(selectOptions('按评级筛选').map((o) => o.label)).toEqual([
      '全部评级',
      'OP',
      'S',
      'A',
      'B',
      'C',
      '其他',
    ]);
    expect(selectValue('按稀有度筛选')).toBe('all');
    expect(selectOptions('按稀有度筛选').map((o) => o.label)).toEqual([
      '全部稀有度',
      '黄金（金）',
      '白银（银）',
      '棱彩',
    ]);
    expect(screen.getByRole('searchbox', { name: '搜索强化符文' })).toHaveAttribute(
      'placeholder',
      '搜索符文名称或描述…',
    );
    expect(container.querySelector('.page.aug-page .aug-toolbar')).not.toBeNull();
    expect(container.querySelector('.page-scroll > #aug-content')).not.toBeNull();

    // loading 态
    expect(screen.getByRole('status')).toHaveTextContent('正在加载强化符文数据…');
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(3);
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
    expect(screen.getByTestId('probe')).toHaveAttribute('data-loading', 'true');

    pending.resolve(makeResponse());
    await flushAsync();

    // 分组标题/计数/顺序
    const groups = Array.from(container.querySelectorAll('.aug-group'));
    expect(groups.map((g) => g.getAttribute('data-tier'))).toEqual(['OP', 'S', 'A']);
    expect(groups[0]?.querySelector('.aug-group-head')).toHaveClass('aug-group-op');
    expect(groups[0]?.querySelector('.aug-group-title')).toHaveTextContent('OP 级符文');
    expect(groups[0]?.querySelector('.aug-group-count')).toHaveTextContent('1 个');
    expect(groups[0]?.querySelector('.aug-tier-badge')).toHaveTextContent('OP');
    expect(groups[1]?.querySelector('.aug-group-title')).toHaveTextContent('S 级符文');
    expect(groups[2]?.querySelector('.aug-group-title')).toHaveTextContent('A 级符文');

    // 卡片与描述清洗
    const cards = Array.from(container.querySelectorAll('.aug-card'));
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveClass('aug-card', 'aug-edge-op');
    expect(cards[0]?.querySelector('.aug-name')).toHaveTextContent('法术风暴');
    expect(cards[0]?.querySelector('.aug-tier-badge')).toHaveTextContent('OP');
    expect(cards[0]?.querySelector('.aug-tier-badge')).toHaveAttribute('title', 'OP.GG 编辑评级');
    expect(cards[0]?.querySelector('.aug-rarity')).toHaveTextContent('黄金');
    expect(cards[0]?.querySelector('.aug-rarity')).toHaveClass('aug-rarity-gold');
    expect(cards[0]?.querySelector('.aug-icon')).toHaveAttribute('src', 'https://example.com/aug.png');
    const opDesc = cards[0]?.querySelector('.aug-desc');
    expect(opDesc?.textContent).toBe('获得 （法强加成） 法强加成效果');
    expect(opDesc?.textContent).not.toContain('%i:');
    expect(cards[1]?.querySelector('.aug-rarity')).toHaveTextContent('白银');
    expect(cards[1]?.querySelector('.aug-icon')).toHaveClass('img-fallback');
    const aDesc = cards[2]?.querySelector('.aug-desc');
    expect(aDesc?.textContent).toContain('第一行\n第二行 （星级） 与  效果');
    expect(aDesc?.textContent).not.toContain('unknownIcon');

    // 统计与概览
    expect(container.querySelector('.aug-content > .list-summary')).toHaveTextContent('显示 3 / 3 个符文');
    const overview = container.querySelector('.comps-overview');
    expect(overview).not.toHaveAttribute('hidden');
    expect(overview?.querySelector('.overview-line')).toHaveTextContent('共 3 个强化符文');
    expect(overview?.querySelector('.overview-line')).toHaveTextContent(
      `数据更新于 ${formatDateTime(META.updatedAt)}`,
    );
    expect(overview?.querySelector('.overview-line')).toHaveTextContent('版本 19.2');
    expect(overview?.querySelector('.overview-badges')).toBeNull();

    // 状态上报
    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-loading', 'false');
    expect(probe).toHaveAttribute('data-error', '');
    expect(probe).toHaveAttribute('data-version', '19.2');
  });

  it('评级/稀有度筛选、140ms 防抖搜索、无匹配与清空筛选', async () => {
    augmentsMock.mockResolvedValue(makeResponse());
    const { container } = renderPage();
    await flushAsync();
    expect(container.querySelectorAll('.aug-card')).toHaveLength(3);

    const summary = () => container.querySelector('.aug-content > .list-summary');

    chooseOption('按评级筛选', 'OP');
    expect(
      Array.from(container.querySelectorAll('.aug-group')).map((g) => g.getAttribute('data-tier')),
    ).toEqual(['OP']);
    expect(container.querySelectorAll('.aug-card')).toHaveLength(1);
    expect(summary()).toHaveTextContent('显示 1 / 3 个符文 · 评级 OP');

    chooseOption('按稀有度筛选', '白银（银）');
    expect(container.querySelectorAll('.aug-card')).toHaveLength(0);
    expect(summary()).toHaveTextContent('显示 0 / 3 个符文 · 评级 OP · 稀有度 白银');
    expect(screen.getByText('没有匹配的强化符文')).toBeInTheDocument();
    expect(screen.getByText('试试更换评级、稀有度或清空搜索关键词。')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
    expect(selectValue('按评级筛选')).toBe('all');
    expect(selectValue('按稀有度筛选')).toBe('all');
    expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
    expect(summary()).toHaveTextContent('显示 3 / 3 个符文');
    expect(summary()).not.toHaveTextContent('评级');

    vi.useFakeTimers();
    try {
      const input = screen.getByRole('searchbox', { name: '搜索强化符文' });
      fireEvent.change(input, { target: { value: '钢铁' } });
      expect(input).toHaveValue('钢铁');
      expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(139);
      });
      expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(container.querySelectorAll('.aug-card')).toHaveLength(1);
      expect(screen.getByText('钢铁壁垒')).toBeInTheDocument();
      expect(summary()).toHaveTextContent('显示 1 / 3 个符文 · 关键词「钢铁」');

      // 未触发防抖前点“清空搜索”：立即恢复并取消挂起的防抖
      fireEvent.change(input, { target: { value: '棱彩' } });
      expect(container.querySelectorAll('.aug-card')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
      expect(input).toHaveValue('');
      expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
      expect(summary()).toHaveTextContent('显示 3 / 3 个符文');
      expect(summary()).not.toHaveTextContent('关键词');
    } finally {
      vi.useRealTimers();
    }
  });

  it('搜索无匹配显示空态；点击“清空筛选”同时清空搜索并恢复全部', async () => {
    augmentsMock.mockResolvedValue(makeResponse());
    const { container } = renderPage();
    await flushAsync();

    vi.useFakeTimers();
    try {
      const input = screen.getByRole('searchbox', { name: '搜索强化符文' });
      fireEvent.change(input, { target: { value: '不存在' } });
      act(() => {
        vi.advanceTimersByTime(140);
      });
      expect(screen.getByText('没有匹配的强化符文')).toBeInTheDocument();
      expect(container.querySelector('.aug-content > .list-summary')).toHaveTextContent(
        '显示 0 / 3 个符文 · 关键词「不存在」',
      );
      fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
      expect(input).toHaveValue('');
      expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
      expect(container.querySelector('.aug-content > .list-summary')).toHaveTextContent(
        '显示 3 / 3 个符文',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('加载失败显示错误态与自动错误 toast；重试失败 toast、重试成功恢复', async () => {
    augmentsMock.mockRejectedValueOnce(new Error('网络异常'));
    const { container } = renderPage(true);
    await flushAsync();

    const errorBox = container.querySelector('.state-box.state-error');
    expect(errorBox).not.toBeNull();
    expect(errorBox).toHaveTextContent('加载强化符文失败');
    expect(errorBox).toHaveTextContent('网络异常');
    expect(errorBox?.querySelector('button')).toHaveTextContent('重试');
    expect(container.querySelector('.comps-overview')).toHaveAttribute('hidden');
    expect(screen.getByText('加载强化符文失败：网络异常')).toBeInTheDocument();
    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-loading', 'false');
    expect(probe).toHaveAttribute('data-error', '网络异常');

    // 重试失败：重新进入加载态，失败后再次 toast
    const retry = deferred<AugmentsResponse>();
    augmentsMock.mockReturnValueOnce(retry.promise);
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(screen.getByRole('status')).toHaveTextContent('正在加载强化符文数据…');
    expect(probe).toHaveAttribute('data-loading', 'true');
    retry.reject(new Error('重试也失败'));
    await flushAsync();
    expect(container.querySelector('.state-box.state-error')).toHaveTextContent('重试也失败');
    expect(screen.getByText('加载强化符文失败：重试也失败')).toBeInTheDocument();
    expect(augmentsMock).toHaveBeenCalledTimes(2);

    // 重试成功
    augmentsMock.mockResolvedValueOnce(makeResponse());
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await flushAsync();
    expect(container.querySelector('.state-error')).toBeNull();
    expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
    expect(probe).toHaveAttribute('data-loading', 'false');
    expect(probe).toHaveAttribute('data-error', '');
    expect(augmentsMock).toHaveBeenCalledTimes(3);
  });

  it('空数据（augments: []）显示空态与“重新加载”，概览显示共 0 个', async () => {
    augmentsMock.mockResolvedValueOnce(makeResponse([]));
    const { container } = renderPage();
    await flushAsync();

    expect(screen.getByText('暂无强化符文数据')).toBeInTheDocument();
    expect(screen.getByText('op.gg 未返回可展示的强化符文梯度，可稍后点击刷新重试。')).toBeInTheDocument();
    expect(container.querySelector('.comps-overview')).not.toHaveAttribute('hidden');
    expect(container.querySelector('.overview-line')).toHaveTextContent('共 0 个强化符文');
    expect(container.querySelector('.aug-content > .list-summary')).toBeNull();
    expect(container.querySelector('.state-error')).toBeNull();

    augmentsMock.mockResolvedValueOnce(makeResponse());
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }));
    await flushAsync();
    expect(screen.queryByText('暂无强化符文数据')).toBeNull();
    expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
    expect(augmentsMock).toHaveBeenCalledTimes(2);
  });

  it('缓存命中直接渲染且离线缓存回退不报错；全局刷新强制请求并更新', async () => {
    dataCache.setAugments(
      makeResponse(AUGMENTS, { cache: { fromCache: true, cachedAt: '2026-12-17T07:00:00.000Z' } }),
    );
    augmentsMock.mockResolvedValueOnce(
      makeResponse([makeAug({ key: 'new-1', name: '刷新后的符文', opTier: 'S', rarity: 'gold' })], {
        cache: { fromCache: false, cachedAt: '2026-12-17T09:00:00.000Z' },
      }),
    );
    const { container } = renderPage(true);

    expect(augmentsMock).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.aug-card')).toHaveLength(3);
    expect(screen.getAllByText('当前为离线缓存回退')).toHaveLength(1);
    expect(container.querySelector('.overview-badges .tag.tag-warn')).toHaveTextContent(
      '当前为离线缓存回退',
    );
    expect(container.querySelector('.state-error')).toBeNull();
    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-loading', 'false');
    expect(probe).toHaveAttribute('data-error', '');

    fireEvent.click(screen.getByRole('button', { name: '触发刷新' }));
    await flushAsync();
    expect(augmentsMock).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('.aug-card')).toHaveLength(1);
    expect(screen.getByText('刷新后的符文')).toBeInTheDocument();
    expect(screen.queryByText('当前为离线缓存回退')).toBeNull();
    expect(probe).toHaveAttribute('data-loading', 'false');
    expect(probe).toHaveAttribute('data-error', '');
  });

  it('缺字段/未知枚举脏数据容错：未命名符文、暂无描述、其他评级、未知稀有度原样', async () => {
    augmentsMock.mockResolvedValueOnce(
      json<AugmentsResponse>({
        augments: [
          { name: '', description: '', imageUrl: '', opTier: 'X', rarity: 'mythic' },
          { name: '半成品', opTier: 'OP', rarity: 'GOLD', description: '只有名称' },
        ],
        meta: {},
        cache: { fromCache: false, cachedAt: null },
      }),
    );
    const { container } = renderPage();
    await flushAsync();

    const groups = Array.from(container.querySelectorAll('.aug-group'));
    expect(groups.map((g) => g.getAttribute('data-tier'))).toEqual(['OP', 'OTHER']);
    const cards = Array.from(container.querySelectorAll('.aug-card'));
    expect(cards[0]).toHaveClass('aug-edge-op');
    expect(cards[1]).toHaveClass('aug-edge-other');
    expect(screen.getByText('半成品')).toBeInTheDocument();
    expect(screen.getByText('未命名符文')).toBeInTheDocument();
    expect(screen.getAllByText('暂无描述')).toHaveLength(1);
    expect(screen.getByText('其他评级')).toBeInTheDocument();
    expect(screen.getByText('黄金')).toBeInTheDocument();
    expect(screen.getByText('mythic')).toBeInTheDocument();
  });
});
