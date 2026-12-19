/**
 * 标题栏状态指示器纯模型（与旧版 renderStatus 逐字对齐）。
 * 优先级：loading > error > cache > local > label > idle。
 */
import type { CacheInfo, StatusMeta } from '../types';
import { formatDateTime, int } from './format';
import { regionLabel } from './labels';

/** 状态机取值（对应旧 data-state）。 */
export type StatusState = 'idle' | 'loading' | 'error' | 'cache' | 'live' | 'local';

/** buildStatusView 入参（字段含义同旧 app.setStatus）。 */
export interface StatusInput {
  loading?: boolean;
  error?: string | null;
  cache?: CacheInfo | null;
  meta?: StatusMeta | null;
  local?: boolean;
  label?: string | null;
}

/** 状态指示器视图模型。 */
export interface StatusView {
  state: StatusState;
  /**
   * 圆点颜色 class（语义色，不是数据状态）：
   * is-idle 中性 / is-success 绿色（实时、缓存回退、本地均算成功）/ is-loading 黄色 / is-error 红色。
   */
  dotClass: string;
  /** 完整状态文本（旧 fullText，用于 aria-label 与默认 title）。 */
  fullText: string;
  /** 悬停 title：fullText +（meta 有内容时换行追加详细字段）。 */
  title: string;
  /** 是否需要错误样式（旧 titlebar-status.has-error：!!error && !loading）。 */
  hasError: boolean;
}

function metaSummary(meta: StatusMeta | null): { versionText: string; metaTip: string } {
  if (!meta) return { versionText: '', metaTip: '' };
  const vparts: string[] = [];
  const patch = meta.patch ? String(meta.patch) : '';
  const version = meta.version ? String(meta.version) : '';
  const artifactVersion = meta.artifactVersion ? String(meta.artifactVersion) : '';
  if (patch) vparts.push('补丁 ' + patch);
  if (version && version !== patch) vparts.push('版本 ' + version);
  if (!vparts.length && artifactVersion) vparts.push(artifactVersion);

  const tip: string[] = [];
  if (patch) tip.push('补丁：' + patch);
  if (version) tip.push('版本：' + version);
  if (artifactVersion) tip.push('数据版本：' + artifactVersion);
  if (meta.runId) tip.push('运行 ID：' + String(meta.runId));
  const regionText = regionLabel(meta.region);
  if (regionText) tip.push('区域：' + regionText);
  if (meta.updatedAt) tip.push('数据更新：' + formatDateTime(meta.updatedAt));
  if (typeof meta.gameCount === 'number' && Number.isFinite(meta.gameCount)) {
    tip.push('样本对局：' + int(meta.gameCount));
  }
  if (meta.newPatchAnalyzing) tip.push('新补丁分析中');
  return { versionText: vparts.join(' · '), metaTip: tip.join('\n') };
}

/** 根据页面状态构建标题栏状态指示器视图（纯函数）。 */
export function buildStatusView(status: StatusInput | null = {}): StatusView {
  const s: StatusInput = status ?? {};
  const loading = !!s.loading;
  const errorText = s.error ? String(s.error) : '';
  const cache = s.cache !== null && typeof s.cache === 'object' ? s.cache : null;
  const meta: StatusMeta | null = s.meta !== null && typeof s.meta === 'object' ? s.meta : null;
  const local = !!s.local;
  const label = s.label ? String(s.label) : '';

  const { versionText, metaTip } = metaSummary(meta);

  let state: StatusState = 'idle';
  let dotClass = 'is-idle';
  let fullText = '暂无数据';

  if (loading) {
    state = 'loading';
    dotClass = 'is-loading';
    fullText = '加载中…';
  } else if (errorText) {
    state = 'error';
    dotClass = 'is-error';
    fullText = '加载失败 · 错误：' + errorText;
  } else if (cache) {
    const at = cache.cachedAt ? cache.cachedAt : null;
    const atFull = at ? formatDateTime(at) : '';
    const atCompact = at ? formatDateTime(at, true) : '';
    const hasAt = !!(at && atFull && atFull !== '—');
    if (cache.fromCache) {
      state = 'cache';
      // 缓存回退不是错误：仍表示本页数据可用，圆点用成功色。
      dotClass = 'is-success';
      fullText = '离线缓存' + (hasAt ? '（缓存于 ' + atFull + '）' : '');
      if (versionText) fullText += ' · ' + versionText;
    } else {
      state = 'live';
      dotClass = 'is-success';
      fullText =
        '实时数据' +
        (versionText ? ' · ' + versionText : '') +
        (hasAt ? ' · 更新于 ' + atFull : atCompact && atCompact !== '—' ? ' · 更新于 ' + atCompact : '');
    }
  } else if (local) {
    state = 'local';
    dotClass = 'is-success';
    fullText = label || '本地数据';
  } else if (label) {
    state = 'idle';
    dotClass = 'is-idle';
    fullText = label;
  }

  const title = metaTip ? fullText + '\n' + metaTip : fullText;
  const hasError = !!errorText && !loading;
  return { state, dotClass, fullText, title, hasError };
}
