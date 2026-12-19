import { describe, expect, it } from 'vitest';
import { formatDateTime } from './format';
import { buildStatusView } from './statusModel';

const ISO = '2026-12-17T08:00:00';
const FULL = formatDateTime(ISO);

describe('buildStatusView 基础与优先级', () => {
  it('idle 默认状态', () => {
    const idle = { state: 'idle', dotClass: 'is-idle', fullText: '暂无数据', title: '暂无数据', hasError: false };
    expect(buildStatusView({})).toEqual(idle);
    expect(buildStatusView()).toEqual(idle);
    expect(buildStatusView(null)).toEqual(idle);
    expect(buildStatusView({ label: '' })).toEqual(idle);
    expect(buildStatusView({ label: null, loading: false, local: false })).toEqual(idle);
  });

  it('loading 优先级最高，且不标记 hasError', () => {
    const view = buildStatusView({
      loading: true,
      error: '失败',
      cache: { fromCache: true, cachedAt: ISO },
      local: true,
      label: '本地',
      meta: { patch: '19.2' },
    });
    expect(view.state).toBe('loading');
    expect(view.dotClass).toBe('is-loading');
    expect(view.fullText).toBe('加载中…');
    expect(view.title).toBe('加载中…\n补丁：19.2');
    expect(view.hasError).toBe(false);
  });

  it('error 优先于 cache/local/label，并忽略 cache/meta 的版本片段', () => {
    const view = buildStatusView({
      error: '网络错误',
      cache: { fromCache: false, cachedAt: ISO },
      local: true,
      label: '本地',
      meta: { patch: '19.2', artifactVersion: 'set19-v48', updatedAt: ISO },
    });
    expect(view).toEqual({
      state: 'error',
      dotClass: 'is-error',
      fullText: '加载失败 · 错误：网络错误',
      title: `加载失败 · 错误：网络错误\n补丁：19.2\n数据版本：set19-v48\n数据更新：${FULL}`,
      hasError: true,
    });
    expect(buildStatusView({ loading: true, error: 'e' }).hasError).toBe(false);
    expect(buildStatusView({ error: '' })).toEqual(buildStatusView({}));
    expect(buildStatusView({ error: '出错' }).hasError).toBe(true);
  });

  it('cache 优先于 local / label；local 优先于 label', () => {
    expect(buildStatusView({ cache: { fromCache: false, cachedAt: null }, local: true, label: '本地' }).state).toBe('live');
    expect(buildStatusView({ error: 'x', cache: { fromCache: true, cachedAt: ISO }, local: true }).state).toBe('error');
    expect(buildStatusView({ local: true, label: '自定义' }).state).toBe('local');
    expect(buildStatusView({ label: '自定义' }).state).toBe('idle');
  });
});

describe('buildStatusView 实时 / 离线缓存', () => {
  it('实时数据：补丁与版本片段 + 更新于 cachedAt', () => {
    const live = buildStatusView({
      cache: { fromCache: false, cachedAt: ISO },
      meta: { patch: '19.2', version: '19.2' },
    });
    expect(live).toEqual({
      state: 'live',
      dotClass: 'is-success',
      fullText: `实时数据 · 补丁 19.2 · 更新于 ${FULL}`,
      title: `实时数据 · 补丁 19.2 · 更新于 ${FULL}\n补丁：19.2\n版本：19.2`,
      hasError: false,
    });

    const different = buildStatusView({
      cache: { fromCache: false, cachedAt: null },
      meta: { patch: '19.2', version: '19.1c' },
    });
    expect(different.fullText).toBe('实时数据 · 补丁 19.2 · 版本 19.1c');
    expect(different.title).toBe('实时数据 · 补丁 19.2 · 版本 19.1c\n补丁：19.2\n版本：19.1c');
  });

  it('版本片段回退：无 patch 只有 version；皆无时用 artifactVersion', () => {
    const versionOnly = buildStatusView({ cache: { fromCache: false, cachedAt: null }, meta: { version: '19.1c' } });
    expect(versionOnly.fullText).toBe('实时数据 · 版本 19.1c');
    expect(versionOnly.title).toBe('实时数据 · 版本 19.1c\n版本：19.1c');

    const artifactOnly = buildStatusView({ cache: { fromCache: false, cachedAt: null }, meta: { artifactVersion: 'set19-v48' } });
    expect(artifactOnly.fullText).toBe('实时数据 · set19-v48');
    expect(artifactOnly.title).toBe('实时数据 · set19-v48\n数据版本：set19-v48');

    const withPatch = buildStatusView({
      cache: { fromCache: false, cachedAt: null },
      meta: { patch: '19.2', artifactVersion: 'set19-v48' },
    });
    expect(withPatch.fullText).toBe('实时数据 · 补丁 19.2');
    expect(withPatch.title).toBe('实时数据 · 补丁 19.2\n补丁：19.2\n数据版本：set19-v48');
  });

  it('实时数据无 cachedAt / cachedAt 非法时省略更新于片段', () => {
    const noAt = buildStatusView({ cache: { fromCache: false, cachedAt: null } });
    expect(noAt.fullText).toBe('实时数据');
    expect(noAt.title).toBe('实时数据');
    const invalidAt = buildStatusView({ cache: { fromCache: false, cachedAt: 'bad' } });
    expect(invalidAt.fullText).toBe('实时数据');
    expect(invalidAt.state).toBe('live');
  });

  it('离线缓存：fromCache=true 显示缓存时间与版本片段', () => {
    const offline = buildStatusView({
      cache: { fromCache: true, cachedAt: ISO },
      meta: { patch: '19.2' },
    });
    expect(offline).toEqual({
      state: 'cache',
      dotClass: 'is-success',
      fullText: `离线缓存（缓存于 ${FULL}） · 补丁 19.2`,
      title: `离线缓存（缓存于 ${FULL}） · 补丁 19.2\n补丁：19.2`,
      hasError: false,
    });

    const offlineNoAt = buildStatusView({ cache: { fromCache: true, cachedAt: null }, meta: { version: '19.1c' } });
    expect(offlineNoAt.fullText).toBe('离线缓存 · 版本 19.1c');
    expect(offlineNoAt.state).toBe('cache');

    const offlineInvalid = buildStatusView({ cache: { fromCache: true, cachedAt: 'bad' } });
    expect(offlineInvalid.fullText).toBe('离线缓存');

    const offlineNoVersion = buildStatusView({ cache: { fromCache: true, cachedAt: ISO } });
    expect(offlineNoVersion.fullText).toBe(`离线缓存（缓存于 ${FULL}）`);
  });
});

describe('buildStatusView local / label 与 meta title', () => {
  it('local 与 label 文案', () => {
    expect(buildStatusView({ local: true })).toEqual({
      state: 'local',
      dotClass: 'is-success',
      fullText: '本地数据',
      title: '本地数据',
      hasError: false,
    });
    expect(buildStatusView({ local: true, label: '离线收藏' })).toEqual({
      state: 'local',
      dotClass: 'is-success',
      fullText: '离线收藏',
      title: '离线收藏',
      hasError: false,
    });
    expect(buildStatusView({ label: '自定义状态' })).toEqual({
      state: 'idle',
      dotClass: 'is-idle',
      fullText: '自定义状态',
      title: '自定义状态',
      hasError: false,
    });
    expect(buildStatusView({ label: '自定义', meta: { region: 'global' } }).title).toBe('自定义\n区域：全球');
  });

  it('meta 详细字段逐字换行追加到 title', () => {
    const view = buildStatusView({
      cache: { fromCache: false, cachedAt: ISO },
      meta: {
        patch: '19.2',
        version: '19.1c',
        artifactVersion: 'set19-v48',
        runId: '20261216T201110Z',
        region: 'global',
        updatedAt: ISO,
        gameCount: 12345.6,
        newPatchAnalyzing: true,
      },
    });
    expect(view.fullText).toBe(`实时数据 · 补丁 19.2 · 版本 19.1c · 更新于 ${FULL}`);
    expect(view.title).toBe(
      [
        `实时数据 · 补丁 19.2 · 版本 19.1c · 更新于 ${FULL}`,
        '补丁：19.2',
        '版本：19.1c',
        '数据版本：set19-v48',
        '运行 ID：20261216T201110Z',
        '区域：全球',
        `数据更新：${FULL}`,
        '样本对局：12,346',
        '新补丁分析中',
      ].join('\n'),
    );
  });

  it('meta 缺省 / 0 样本 / false 标志的处理', () => {
    expect(buildStatusView({ meta: {} }).title).toBe('暂无数据');
    expect(buildStatusView({ meta: { gameCount: 0, newPatchAnalyzing: false, region: '' } }).title).toBe(
      '暂无数据\n样本对局：0',
    );
    expect(buildStatusView({ local: true, meta: { runId: 'r1', region: 'kr' } }).title).toBe(
      '本地数据\n运行 ID：r1\n区域：韩服',
    );
    expect(buildStatusView({ meta: { region: 'sea' } }).title).toBe('暂无数据\n区域：sea');
    expect(buildStatusView({ meta: { region: '   ' } }).title).toBe('暂无数据');
  });
});
