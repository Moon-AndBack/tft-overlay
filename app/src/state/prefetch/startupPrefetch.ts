/**
 * 启动静默预取：应用启动时以受限并发（STARTUP_PREFETCH_CONCURRENCY）拉取各页面首屏所需的
 * 固定数据命令，成功后回填内存 dataCache（后端成功即写盘缓存），供页面打开时先展示本地数据。
 *
 * 约束：
 * - 不阻塞 UI：在 effect 中 fire-and-forget，永不 reject、不弹 toast、不改变页面状态。
 * - 仅 Tauri 运行时执行（非 Tauri 环境没有后端，invoke 必然失败）。
 * - 详情类命令（compDetail / championDetail / itemDetail）必须带实体 id，
 *   启动时没有合法 id，无法固定预取；它们在页面打开时由 useOpggQuery 做磁盘优先 + 后台刷新。
 */
import { useEffect, useRef } from 'react';
import { augments, champions, comps, itemStats, itemsGuide } from '../../api';
import { isTauriRuntime } from '../../api/client';
import { dataCache } from '../../lib/dataCache';
import { DEFAULT_FILTERS } from '../../lib/filters';
import type { CompFilters } from '../../types';

/**
 * 装备排行页默认段位（与 items/itemRankLogic 的 DEFAULT_ITEM_TIER 一致）。
 * state 层不 import 页面模块，这里保留同名常量。
 */
const ITEM_STATS_DEFAULT_TIER = 'ALL';

/** 启动预取最大并发：同时只拉起少数固定命令，避免争抢后端 worker 拖慢首屏。 */
export const STARTUP_PREFETCH_CONCURRENCY = 3;

export interface StartupPrefetchOptions {
  /** 预取使用的筛选条件，默认 DEFAULT_FILTERS（global / EMERALD+ / 72）。 */
  filters?: CompFilters;
  /** 装备排行预取段位，默认 ALL。 */
  itemTier?: string;
}

async function silently(task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch {
    /* 静默：预取失败不影响任何 UI 与页面状态 */
  }
}

/**
 * 以最多 `limit` 个并发执行任务（worker 池式信号量）：一个任务结束即补位下一个。
 * 任务本身经 silently 包裹，永不 reject。
 */
async function runWithConcurrency(
  tasks: ReadonlyArray<() => Promise<void>>,
  limit: number,
): Promise<void> {
  const size = Math.max(1, Math.min(limit, tasks.length));
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next;
      next += 1;
      await silently(tasks[index]);
    }
  };
  await Promise.all(Array.from({ length: size }, () => worker()));
}

/**
 * 并发执行启动预取，永不 reject。
 * 固定命令：comps / champions / augments / itemsGuide / itemStats（各自默认参数）。
 */
export function runStartupPrefetch(options?: StartupPrefetchOptions): Promise<void> {
  if (!isTauriRuntime()) return Promise.resolve();
  const filters = options?.filters ?? DEFAULT_FILTERS;
  const itemTier = options?.itemTier ?? ITEM_STATS_DEFAULT_TIER;
  const itemFilters = { region: filters.region, tier: itemTier };

  const tasks: Array<() => Promise<void>> = [
    () =>
      comps(filters).then((response) => {
        dataCache.setComps(filters, response);
      }),
    () =>
      champions({ region: filters.region }).then((response) => {
        dataCache.setChampions(filters.region, response);
      }),
    () =>
      augments().then((response) => {
        dataCache.setAugments(response);
      }),
    () =>
      itemsGuide().then((response) => {
        dataCache.setItemsGuide(response);
      }),
    () =>
      itemStats(itemFilters).then((response) => {
        dataCache.setItemStats(itemFilters, response);
      }),
  ];
  return runWithConcurrency(tasks, STARTUP_PREFETCH_CONCURRENCY);
}

/** 挂载一次后触发启动预取（StrictMode 双重 effect 也只跑一次）。 */
export function useStartupPrefetch(): void {
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void runStartupPrefetch();
  }, []);
}
