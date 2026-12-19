/**
 * 通用 op.gg 数据查询 hook（内存缓存 / 磁盘缓存优先 / stale-while-revalidate /
 * 10 秒超时降级 / 竞态丢弃 / 失败提示）。
 * - cacheKey 为 null：停用（loading=false，不请求）
 * - 首次启用或 key 变化：
 *   1) 内存缓存命中 → 立即展示；仅在 Tauri 运行时且超出新鲜期（FRESH_CACHE_WINDOW_MS）
 *      才后台刷新（stale-while-revalidate），新鲜期内跳过重复请求
 *   2) 内存未命中且适配器提供 load() → 先读磁盘缓存（opgg_read_cache），命中立即展示；
 *      磁盘 payload 的 cache.cachedAt 超出新鲜期才后台刷新
 *   3) 都没有 → loading=true 并发起请求
 * - 10 秒超时（timeoutMs）：云端请求超时后结束 loading / revalidating，继续展示旧数据且不报错；
 *   晚到的响应仍可切换为云端数据（seq 守卫，过期响应丢弃）
 * - 自动请求失败：无数据时清空 data、error=message，并按 errorToast 配置 toast；
 *   已有数据（缓存回退/后台刷新）时保留旧数据，不把缓存回退当错误
 * - refresh()：强制绕过缓存并写回缓存；失败时清空 data、置 error，但不弹 query 级 toast 且 reject，
 *   由调用方（如 ShellProvider.refreshCurrent）统一 toast
 * - 竞态守卫：卸载或 key 变化后过期响应（含磁盘读取）丢弃
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isTauriRuntime } from '../../api/client';
import { normalizeErrorMessage } from '../../api/errors';
import { useToast } from '../toast/ToastProvider';

export interface QueryErrorToast {
  prefix: string;
  duration?: number;
}

export interface QueryCacheAdapter<T> {
  get(): T | null;
  set(response: T): void;
  /**
   * 可选：内存缓存条目的写入时间（ms 时间戳）。
   * 在新鲜期内时后台刷新跳过；未提供视为未知，照常刷新。
   */
  getFetchedAt?(): number | null;
  /** 可选：读取磁盘缓存（仅在 Tauri 运行时调用；未命中返回 null）。 */
  load?(): Promise<T | null>;
}

export interface UseOpggQueryOptions<T> {
  cacheKey: string | null;
  cache?: QueryCacheAdapter<T> | null;
  fetcher: () => Promise<T>;
  errorToast?: QueryErrorToast | null;
  initial?: T | null;
  /** 云端请求超时（ms），默认 10000；超时只结束 loading/revalidating，不取消请求、不报错。 */
  timeoutMs?: number;
}

export interface OpggQueryResult<T> {
  data: T | null;
  /** 前台加载：当前没有可展示数据时的加载态。 */
  loading: boolean;
  /** 后台刷新：已有数据展示时仍在请求云端（不影响 data）。 */
  revalidating: boolean;
  error: string | null;
  ensure: () => void;
  refresh: () => Promise<void>;
}

interface QueryState<T> {
  data: T | null;
  loading: boolean;
  revalidating: boolean;
  error: string | null;
}

type RequestMode = 'auto' | 'refresh';

/** 默认云端请求超时：10 秒未返回就继续展示旧数据。 */
export const DEFAULT_QUERY_TIMEOUT_MS = 10_000;

/** 缓存新鲜期：写入时间（fetchedAt）或响应 cache.cachedAt 在 60 秒内时，后台刷新直接跳过。 */
export const FRESH_CACHE_WINDOW_MS = 60_000;

/** 时间戳是否在新鲜期内；未来时间戳（时钟偏移）不视为新鲜，避免永远不刷新。 */
export function isFreshTimestamp(
  at: number | null | undefined,
  now: number = Date.now(),
  windowMs: number = FRESH_CACHE_WINDOW_MS,
): boolean {
  if (typeof at !== 'number' || !Number.isFinite(at)) return false;
  const age = now - at;
  return age >= 0 && age < windowMs;
}

/** 从响应 payload 的 cache.cachedAt（ISO 字符串）解析毫秒时间戳；缺失或非法返回 null。 */
export function payloadCachedAtMs(payload: unknown): number | null {
  if (payload === null || typeof payload !== 'object') return null;
  const cache = (payload as { cache?: unknown }).cache;
  if (cache === null || typeof cache !== 'object') return null;
  const raw = (cache as { cachedAt?: unknown }).cachedAt;
  if (typeof raw !== 'string' || raw.length === 0) return null;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? at : null;
}

function readCache<T>(cache: QueryCacheAdapter<T> | null | undefined): T | null {
  if (!cache) return null;
  try {
    return cache.get();
  } catch {
    return null;
  }
}

function writeCache<T>(cache: QueryCacheAdapter<T> | null, response: T): void {
  if (!cache) return;
  try {
    cache.set(response);
  } catch {
    /* 缓存写入失败不影响展示 */
  }
}

/** 读取适配器提供的内存缓存写入时间；未提供或抛错时返回 null（视为未知，照常刷新）。 */
function readFetchedAt<T>(cache: QueryCacheAdapter<T> | null | undefined): number | null {
  if (!cache || typeof cache.getFetchedAt !== 'function') return null;
  try {
    const at = cache.getFetchedAt();
    return typeof at === 'number' && Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

export function useOpggQuery<T>(options: UseOpggQueryOptions<T>): OpggQueryResult<T> {
  const toast = useToast();
  const cacheKey = options.cacheKey;

  const [state, setState] = useState<QueryState<T>>(() => {
    if (cacheKey === null) {
      return { data: options.initial ?? null, loading: false, revalidating: false, error: null };
    }
    const cached = readCache(options.cache);
    if (cached !== null) {
      return { data: cached, loading: false, revalidating: false, error: null };
    }
    return { data: options.initial ?? null, loading: true, revalidating: false, error: null };
  });

  const stateRef = useRef(state);
  const seqRef = useRef(0);
  const activeKeyRef = useRef<string | null>(cacheKey);
  const cacheRef = useRef(options.cache ?? null);
  const fetcherRef = useRef(options.fetcher);
  const errorToastRef = useRef(options.errorToast ?? null);
  const initialRef = useRef(options.initial ?? null);
  const timeoutMsRef = useRef(options.timeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timedOutSeqRef = useRef(0);
  const mountedRef = useRef(true);

  cacheRef.current = options.cache ?? null;
  fetcherRef.current = options.fetcher;
  errorToastRef.current = options.errorToast ?? null;
  initialRef.current = options.initial ?? null;
  timeoutMsRef.current = options.timeoutMs ?? DEFAULT_QUERY_TIMEOUT_MS;

  const commit = useCallback((patch: Partial<QueryState<T>>): void => {
    const next: QueryState<T> = { ...stateRef.current, ...patch };
    stateRef.current = next;
    setState(next);
  }, []);

  const clearTimer = useCallback((): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const beginRequest = useCallback(
    (key: string, mode: RequestMode, background: boolean): Promise<void> => {
      const seq = ++seqRef.current;
      activeKeyRef.current = key;
      timedOutSeqRef.current = 0;
      clearTimer();
      if (mode === 'refresh') {
        commit({ loading: true, error: null });
      } else if (background && stateRef.current.data !== null) {
        // 已有同 key 数据：后台刷新，不打断展示（loading 保持 false）
        commit({ revalidating: true });
      } else {
        commit({ data: initialRef.current, loading: true, revalidating: false, error: null });
      }

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (!mountedRef.current || seq !== seqRef.current) return;
        timedOutSeqRef.current = seq;
        commit({ loading: false, revalidating: false });
      }, timeoutMsRef.current);

      let request: Promise<T>;
      try {
        request = Promise.resolve(fetcherRef.current());
      } catch (err) {
        request = Promise.reject(err);
      }

      const accept = (): boolean => {
        if (!mountedRef.current || seq !== seqRef.current) return false;
        clearTimer();
        return true;
      };

      return request.then(
        (result) => {
          if (!accept()) return;
          timedOutSeqRef.current = 0;
          writeCache(cacheRef.current, result);
          commit({ data: result, loading: false, revalidating: false, error: null });
        },
        (err: unknown) => {
          if (!accept()) return;
          const message = normalizeErrorMessage(err);
          if (timedOutSeqRef.current === seq) {
            // 超时后的晚到失败：保留旧数据，不置错误、不 toast
            timedOutSeqRef.current = 0;
            if (mode === 'refresh') throw err;
            return;
          }
          if (mode === 'refresh') {
            commit({ data: null, loading: false, revalidating: false, error: message });
            throw err;
          }
          if (background && stateRef.current.data !== null) {
            // 后台刷新失败：保留已有数据（缓存回退不算错误），不弹 toast
            commit({ revalidating: false });
            return;
          }
          commit({ data: null, loading: false, revalidating: false, error: message });
          const cfg = errorToastRef.current;
          if (cfg) toast(cfg.prefix + message, 'error', cfg.duration);
        },
      );
    },
    [clearTimer, commit, toast],
  );

  /** 无内存缓存时：Tauri 运行时先读磁盘缓存（命中先展示），随后无论命中与否都后台/前台请求云端。 */
  const beginAcquire = useCallback(
    (key: string): void => {
      const adapter = cacheRef.current;
      const loader =
        adapter && typeof adapter.load === 'function' && isTauriRuntime()
          ? adapter.load
          : null;
      if (!loader) {
        void beginRequest(key, 'auto', false);
        return;
      }
      const seq = ++seqRef.current;
      activeKeyRef.current = key;
      timedOutSeqRef.current = 0;
      clearTimer();
      commit({ data: initialRef.current, loading: true, revalidating: false, error: null });

      let request: Promise<T | null>;
      try {
        request = Promise.resolve(loader.call(adapter));
      } catch (err) {
        request = Promise.reject(err);
      }

      request.then(
        (disk) => {
          if (!mountedRef.current || seq !== seqRef.current) return;
          if (disk === null || disk === undefined) {
            void beginRequest(key, 'auto', false);
            return;
          }
          writeCache(cacheRef.current, disk);
          commit({ data: disk, loading: false, revalidating: false, error: null });
          // 磁盘 payload 的 cachedAt 仍在新鲜期内：跳过重复的云端请求
          if (!isFreshTimestamp(payloadCachedAtMs(disk))) {
            void beginRequest(key, 'auto', true);
          }
        },
        () => {
          if (!mountedRef.current || seq !== seqRef.current) return;
          void beginRequest(key, 'auto', false);
        },
      );
    },
    [beginRequest, clearTimer, commit],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      seqRef.current++;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    clearTimer();
    seqRef.current++;
    timedOutSeqRef.current = 0;
    activeKeyRef.current = cacheKey;
    if (cacheKey === null) {
      commit({ data: initialRef.current, loading: false, revalidating: false, error: null });
      return;
    }
    const cached = readCache(cacheRef.current);
    if (cached !== null) {
      commit({ data: cached, loading: false, revalidating: false, error: null });
      // 内存条目仍在新鲜期内：预取刚写入的数据不重复请求
      if (isTauriRuntime() && !isFreshTimestamp(readFetchedAt(cacheRef.current))) {
        void beginRequest(cacheKey, 'auto', true);
      }
      return;
    }
    beginAcquire(cacheKey);
  }, [cacheKey, beginAcquire, beginRequest, clearTimer, commit]);

  const ensure = useCallback((): void => {
    const key = activeKeyRef.current;
    if (key === null) return;
    const current = stateRef.current;
    if (current.data !== null || current.loading || current.error !== null) return;
    const cached = readCache(cacheRef.current);
    if (cached !== null) {
      commit({ data: cached, loading: false, revalidating: false, error: null });
      if (isTauriRuntime() && !isFreshTimestamp(readFetchedAt(cacheRef.current))) {
        void beginRequest(key, 'auto', true);
      }
      return;
    }
    beginAcquire(key);
  }, [beginAcquire, beginRequest, commit]);

  const refresh = useCallback((): Promise<void> => {
    const key = activeKeyRef.current;
    if (key === null) return Promise.resolve();
    return beginRequest(key, 'refresh', false);
  }, [beginRequest]);

  return {
    data: state.data,
    loading: state.loading,
    revalidating: state.revalidating,
    error: state.error,
    ensure,
    refresh,
  };
}
