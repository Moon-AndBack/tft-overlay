import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChampionBuildRank } from '../ChampionBuildRank';
import { makeBuild, makeBuildItem } from './fixtures';

function item(name: string, category = 'core') {
  return makeBuildItem({ key: `K_${name}`, name, category });
}

/** 构造 op.gg 模型测试数据：builds 三件套（多类别）+ singleItems 全类别单件。 */
function makeDetail() {
  return {
    builds: [
      makeBuild({
        itemCount: 120,
        avgPlacement: 4.8,
        top4Rate: 0.5,
        winRate: 0.08,
        items: [item('组合120-甲', 'core'), item('组合120-乙', 'core'), item('组合120-丙', 'core')],
      }),
      makeBuild({
        itemCount: 200,
        avgPlacement: 3.9,
        top4Rate: 0.6,
        winRate: 0.22,
        items: [item('组合200-甲', 'core'), item('纹章-乙', 'emblem'), item('组合200-丙', 'core')],
      }),
      makeBuild({
        itemCount: 110,
        avgPlacement: 5.1,
        top4Rate: 0.4,
        winRate: 0.05,
        items: [item('神器-甲', 'artifact'), item('基础-乙', 'component'), item('组合110-丙', 'core')],
      }),
      makeBuild({
        itemCount: 90,
        avgPlacement: 4.2,
        top4Rate: 0.55,
        winRate: 0.12,
        items: [item('辅助-甲', 'support'), item('神器-2', 'artifact'), item('光明-丙', 'radiant')],
      }),
      makeBuild({ itemCount: 99, avgPlacement: 3.1, top4Rate: 0.3, winRate: 0.5, items: [item('小场次')] }),
    ],
    singleItems: [
      makeBuild({ itemCount: 150, avgPlacement: 4.6, top4Rate: 0.52, winRate: 0.09, items: [item('成装-无尽', 'core')] }),
      makeBuild({ itemCount: 130, avgPlacement: 4.0, top4Rate: 0.58, winRate: 0.19, items: [item('成装-法爆', ' Core ')] }),
      makeBuild({ itemCount: 99, avgPlacement: 4.3, top4Rate: 0.45, winRate: 0.1, items: [item('成装-99场', 'core')] }),
      makeBuild({ itemCount: 80, avgPlacement: 4.1, top4Rate: 0.5, winRate: 0.14, items: [item('神器-收集者', 'artifact')] }),
      makeBuild({ itemCount: 75, avgPlacement: 3.8, top4Rate: 0.6, winRate: 0.2, items: [item('光明-正义之手', 'radiant')] }),
      makeBuild({ itemCount: 60, avgPlacement: 4.4, top4Rate: 0.48, winRate: 0.11, items: [item('辅助-军团圣盾', 'support')] }),
      makeBuild({ itemCount: 50, avgPlacement: 4.5, top4Rate: 0.4, winRate: 0.08, items: [item('纹章-刺客', 'emblem')] }),
      makeBuild({ itemCount: 40, avgPlacement: 5.0, top4Rate: 0.35, winRate: 0.04, items: [item('暴风大剑', 'component')] }),
    ],
  };
}

function rows(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.build-list-row'));
}

function rowNames(container: HTMLElement): (string | null)[] {
  return rows(container).map((row) => row.querySelector('.build-list-item-name')?.textContent ?? null);
}

function rowCounts(container: HTMLElement): (string | null)[] {
  return rows(container).map((row) => row.querySelectorAll('td')[4]?.textContent ?? null);
}

function rowMetrics(container: HTMLElement): string[][] {
  return rows(container).map((row) =>
    Array.from(row.querySelectorAll('td.build-col-num')).map((td) => td.textContent ?? ''),
  );
}

function categoryButtons(): HTMLButtonElement[] {
  const group = screen.getByRole('group', { name: '装备类别筛选' });
  return within(group).getAllByRole('button') as HTMLButtonElement[];
}

describe('ChampionBuildRank 默认套装 tab（op.gg 模型）', () => {
  it('两个来源 tab、默认按场次降序、套装仅显示图标、四列指标与排序表头', () => {
    const { container } = render(<ChampionBuildRank detailData={makeDetail()} />);
    expect(container.querySelector('#champ-build-rank')).toHaveClass('champ-build-rank');
    expect(screen.getByRole('heading', { level: 3, name: '出装排行' })).toBeInTheDocument();
    expect(screen.getByText('套装 · 5 条')).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['套装5', '单装8']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[0]).toHaveClass('segment', 'build-list-tab', 'is-active');

    // 默认场次降序：200 → 120 → 110 → 99 → 90
    expect(rows(container)).toHaveLength(5);
    expect(rowCounts(container)).toEqual(['200', '120', '110', '99', '90']);

    // 表头列顺序：装备 / 平均名次 / 前四率 / 胜率 / 场次；默认场次激活降序
    const headers = Array.from(container.querySelectorAll('thead th')).map((th) => th.textContent);
    expect(headers).toEqual(['装备', '平均名次', '前四率', '胜率', '场次↓']);
    const countHeader = container.querySelector('th[aria-sort="descending"]');
    expect(countHeader).toHaveTextContent('场次');
    expect(screen.getByRole('button', { name: '切换升降序' })).toHaveTextContent('降序 ↓');

    // 第一行：200 场，平均名次 3.90，前四率 60.00%，胜率 22.00%
    expect(rowMetrics(container)[0]).toEqual(['3.90', '60.00%', '22.00%', '200']);
    expect(rowMetrics(container)[3]).toEqual(['3.10', '30.00%', '50.00%', '99']);

    // 套装 tab = 3 件图标，不显示装备名
    const firstRow = rows(container)[0];
    expect(firstRow.querySelectorAll('.build-list-item')).toHaveLength(3);
    expect(firstRow.querySelectorAll('.build-list-item-name')).toHaveLength(0);
    const imgs = Array.from(firstRow.querySelectorAll('img.item-icon'));
    expect(imgs.map((img) => img.getAttribute('alt'))).toEqual(['组合200-甲', '纹章-乙', '组合200-丙']);
    expect(container.querySelector('.build-pager-total')).toHaveTextContent('共 5 条');
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 1 页');
  });

  it('类别 chips：只显示当前源数据出现的类别，固定顺序，component 不可选；多选 OR 过滤套装', () => {
    const { container } = render(<ChampionBuildRank detailData={makeDetail()} />);
    expect(categoryButtons().map((b) => b.textContent)).toEqual(['全部', '成装', '神器', '光明装备', '辅助装备', '纹章']);
    expect(categoryButtons()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(categoryButtons()[0]).toHaveClass('chip', 'build-cat-chip', 'is-active');

    // 选纹章：仅含纹章的三件套（200）
    fireEvent.click(screen.getByRole('button', { name: '纹章' }));
    expect(screen.getByRole('button', { name: '纹章' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '全部' })).toHaveAttribute('aria-pressed', 'false');
    expect(rowCounts(container)).toEqual(['200']);

    // 加选神器（OR）：含纹章或神器的三件套 = 200、110、90
    fireEvent.click(screen.getByRole('button', { name: '神器' }));
    expect(rowCounts(container)).toEqual(['200', '110', '90']);

    // 取消纹章：只剩神器 → 110、90
    fireEvent.click(screen.getByRole('button', { name: '纹章' }));
    expect(rowCounts(container)).toEqual(['110', '90']);

    // 全部：清空类别恢复 5 条
    fireEvent.click(screen.getByRole('button', { name: '全部' }));
    expect(categoryButtons()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(rowCounts(container)).toEqual(['200', '120', '110', '99', '90']);
  });

  it('单装 tab：8 个单件全部（含 component）；只列出现类别且固定顺序；component 仅「全部」可见；显示图标+名称', () => {
    const { container } = render(<ChampionBuildRank detailData={makeDetail()} />);
    fireEvent.click(screen.getByRole('tab', { name: /^单装/ }));
    expect(screen.getByRole('tab', { name: /^单装/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('单装 · 8 条')).toBeInTheDocument();
    expect(container.querySelector('.build-list-panel')).toHaveAttribute('data-build-panel', 'items');

    expect(categoryButtons().map((b) => b.textContent)).toEqual(['全部', '成装', '神器', '光明装备', '辅助装备', '纹章']);
    // 默认场次降序：150 → 130 → 99 → 80 → 75 → 60 → 50 → 40（含暴风大剑 component）
    expect(rowNames(container)).toEqual([
      '成装-无尽',
      '成装-法爆',
      '成装-99场',
      '神器-收集者',
      '光明-正义之手',
      '辅助-军团圣盾',
      '纹章-刺客',
      '暴风大剑',
    ]);
    expect(rowCounts(container)).toEqual(['150', '130', '99', '80', '75', '60', '50', '40']);
    expect(rows(container)[0].querySelectorAll('.build-list-item-name')).toHaveLength(1);
    expect(rows(container)[0].querySelector('.build-list-item-name')).toHaveTextContent('成装-无尽');

    // 选辅助装备 → 仅辅助-军团圣盾
    fireEvent.click(screen.getByRole('button', { name: '辅助装备' }));
    expect(rowNames(container)).toEqual(['辅助-军团圣盾']);
    expect(rowCounts(container)).toEqual(['60']);

    // 加选纹章（OR）→ 60、50 场
    fireEvent.click(screen.getByRole('button', { name: '纹章' }));
    expect(rowCounts(container)).toEqual(['60', '50']);
  });
});

describe('ChampionBuildRank 搜索、排序与分页交互', () => {
  it('搜索装备名（大小写不敏感、trim、跨三件套任一装备）；无结果空态；清空恢复', () => {
    const detail = {
      builds: [
        makeBuild({
          itemCount: 100,
          items: [item('Infinity Edge', 'core'), item('无尽之刃', 'core'), item('拳套', 'component')],
        }),
        makeBuild({
          itemCount: 80,
          items: [item('Rabadon', 'core'), item('灭世者的死亡之帽', 'core'), item('大棒', 'component')],
        }),
      ],
      singleItems: [
        makeBuild({ itemCount: 120, items: [item('Infinity Edge', 'core')] }),
        makeBuild({ itemCount: 90, items: [item('Rabadon', 'core')] }),
      ],
    };
    const { container } = render(<ChampionBuildRank detailData={detail} />);
    const search = screen.getByRole('searchbox', { name: '搜索装备' });
    fireEvent.change(search, { target: { value: '  infinity ' } });
    expect(rowCounts(container)).toEqual(['100']);
    expect(screen.getByText('套装 · 1 条')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '不存在' } });
    expect(screen.getByText('没有符合条件的装备数据')).toBeInTheDocument();
    expect(rows(container)).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(search).toHaveValue('');
    expect(rowCounts(container)).toEqual(['100', '80']);

    // 单装 tab 中搜索同样生效
    fireEvent.click(screen.getByRole('tab', { name: /^单装/ }));
    fireEvent.change(search, { target: { value: 'RABADON' } });
    expect(rowNames(container)).toEqual(['Rabadon']);
    expect(rowCounts(container)).toEqual(['90']);
  });

  it('列排序：平均名次升序最优（无效排后）、升降切换、前四率/胜率/场次与分页重置', () => {
    const detail = {
      builds: [
        makeBuild({ itemCount: 100, avgPlacement: 4.5, top4Rate: 0.5, winRate: 0.1, items: [item('A')] }),
        makeBuild({ itemCount: 200, avgPlacement: 3.9, top4Rate: 0.6, winRate: 0.2, items: [item('B')] }),
        makeBuild({ itemCount: 50, avgPlacement: undefined as unknown as number, top4Rate: 0.7, winRate: 0.05, items: [item('D')] }),
        makeBuild({ itemCount: 80, avgPlacement: 3.0, top4Rate: 0.4, winRate: 0.3, items: [item('C')] }),
      ],
      singleItems: [],
    };
    const { container } = render(<ChampionBuildRank detailData={detail} />);
    expect(rowCounts(container)).toEqual(['200', '100', '80', '50']);

    const placementBtn = screen.getByRole('button', { name: /平均名次/ });
    const orderBtn = screen.getByRole('button', { name: '切换升降序' });

    // 点平均名次 → 自动升序（最优在前），无效（D）排后
    fireEvent.click(placementBtn);
    expect(placementBtn).toHaveAttribute('aria-pressed', 'true');
    expect(orderBtn).toHaveTextContent('升序 ↑');
    expect(rowCounts(container)).toEqual(['80', '200', '100', '50']);
    expect(rows(container)[3]).toHaveTextContent('—');

    // 切换降序 → 反向，但无效仍排后
    fireEvent.click(orderBtn);
    expect(orderBtn).toHaveTextContent('降序 ↓');
    expect(rowCounts(container)).toEqual(['100', '200', '80', '50']);

    // 前四率 → 默认降序：D(0.7) → B(0.6) → A(0.5) → C(0.4)
    fireEvent.click(screen.getByRole('button', { name: /前四率/ }));
    expect(screen.getByRole('button', { name: /前四率/ })).toHaveAttribute('aria-pressed', 'true');
    expect(placementBtn).toHaveAttribute('aria-pressed', 'false');
    expect(orderBtn).toHaveTextContent('降序 ↓');
    expect(rowCounts(container)).toEqual(['50', '200', '100', '80']);

    // 胜率 → 默认降序：C(0.3) → B(0.2) → A(0.1) → D(0.05)
    fireEvent.click(screen.getByRole('button', { name: /胜率/ }));
    expect(rowCounts(container)).toEqual(['80', '200', '100', '50']);

    // 场次 → 默认降序
    fireEvent.click(screen.getByRole('button', { name: /场次/ }));
    expect(rowCounts(container)).toEqual(['200', '100', '80', '50']);
    expect(container.querySelector('th[aria-sort="descending"]')).toHaveTextContent('场次');
  });

  it('分页：21 条 = 2 页（每页 20），上一页/下一页禁用边界；改筛选/搜索/排序/切 tab 重置到第 1 页', () => {
    const builds = Array.from({ length: 21 }, (_, index) =>
      makeBuild({
        itemCount: 210 - index * 10,
        avgPlacement: 3 + (index % 5) * 0.1,
        top4Rate: 0.5,
        winRate: 0.1,
        items: [item(`装备-${index + 1}`, index === 0 ? 'emblem' : 'core')],
      }),
    );
    const detail = { builds, singleItems: builds.slice(0, 3) };
    const { container } = render(<ChampionBuildRank detailData={detail} />);
    expect(rows(container)).toHaveLength(20);
    expect(rowCounts(container)[0]).toBe('210');
    expect(container.querySelector('.build-pager-total')).toHaveTextContent('共 21 条');
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 2 页');
    const prev = screen.getByRole('button', { name: '上一页' });
    const next = screen.getByRole('button', { name: '下一页' });
    expect(prev).toBeDisabled();
    expect(next).not.toBeDisabled();

    fireEvent.click(next);
    expect(rows(container)).toHaveLength(1);
    expect(rowCounts(container)).toEqual(['10']);
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 2 / 2 页');
    expect(prev).not.toBeDisabled();
    expect(next).toBeDisabled();

    // 上一页回到第 1 页
    fireEvent.click(prev);
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 2 页');

    // 翻到第 2 页后改类别 → 重置第 1 页（纹章仅 1 条 → 1 页）
    fireEvent.click(next);
    fireEvent.click(screen.getByRole('button', { name: '纹章' }));
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 1 页');
    expect(rowCounts(container)).toEqual(['210']);

    // 清空类别、翻到第 2 页后改排序 → 重置第 1 页
    fireEvent.click(screen.getByRole('button', { name: '全部' }));
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 2 / 2 页');
    fireEvent.click(screen.getByRole('button', { name: /平均名次/ }));
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 2 页');
    expect(rows(container)[0].querySelector('img')?.getAttribute('alt')).toBe('装备-1');

    // 翻到第 2 页后搜索 → 重置第 1 页
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索装备' }), { target: { value: '装备-21' } });
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 1 页');
    expect(rowCounts(container)).toEqual(['10']);

    // 清空搜索并翻到第 2 页后切 tab → 重置第 1 页，且新 tab 只保留可见类别
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    fireEvent.click(screen.getByRole('tab', { name: /^单装/ }));
    expect(container.querySelector('.build-pager-info')).toHaveTextContent('第 1 / 1 页');
    expect(screen.getByText('单装 · 3 条')).toBeInTheDocument();
  });
});

describe('ChampionBuildRank 空态', () => {
  it('无源数据：套装/单装各自空态，chips 仅「全部」，不渲染表格', () => {
    const { container } = render(<ChampionBuildRank detailData={null} />);
    expect(screen.getByText('暂无套装数据')).toBeInTheDocument();
    expect(screen.getByText('op.gg 未返回该英雄的出装统计，可稍后刷新重试。')).toBeInTheDocument();
    expect(container.querySelector('.build-list-empty')).toHaveClass('state-box', 'state-empty', 'state-inline');
    expect(categoryButtons().map((b) => b.textContent)).toEqual(['全部']);
    expect(container.querySelector('.build-table')).toBeNull();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['套装0', '单装0']);

    fireEvent.click(screen.getByRole('tab', { name: /^单装/ }));
    expect(screen.getByText('暂无单装数据')).toBeInTheDocument();
    expect(container.querySelector('.build-table')).toBeNull();
    expect(container.querySelector('.build-pager')).toBeNull();
  });

  it('有源数据但类别/搜索无结果：显示「没有符合条件的装备数据」，仅保留有数据的类别 chips', () => {
    const detail = {
      builds: [],
      singleItems: [
        makeBuild({ itemCount: 100, items: [item('成装-甲', 'core')] }),
        makeBuild({ itemCount: 80, items: [item('基础件', 'component')] }),
      ],
    };
    const { container } = render(<ChampionBuildRank detailData={detail} />);
    // 默认 tab 套装无源数据；切到单装 tab 源数据 2 条，仅 core 可选（component 不列）
    expect(screen.getByText('暂无套装数据')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /^单装/ }));
    expect(categoryButtons().map((b) => b.textContent)).toEqual(['全部', '成装']);
    expect(rowNames(container)).toEqual(['成装-甲', '基础件']);
    fireEvent.click(screen.getByRole('button', { name: '成装' }));
    expect(rowNames(container)).toEqual(['成装-甲']);
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索装备' }), { target: { value: '基础' } });
    expect(screen.getByText('没有符合条件的装备数据')).toBeInTheDocument();
    expect(rows(container)).toHaveLength(0);
  });
});
