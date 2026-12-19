/**
 * 页面状态与刷新注册 hooks：
 * - usePageStatus(status)：浅比较后通过 useLayoutEffect 上报 setStatus，避免重复渲染/死循环
 * - useRegisterRefresh(handler)：挂载/启用注册、更新引用、卸载或置空时清空
 */
import { useLayoutEffect, useRef } from 'react';
import type { CacheInfo, StatusMeta } from '../../types';
import type { StatusInput } from '../../lib/statusModel';
import { useShell } from './ShellProvider';
import type { RefreshHandler } from './ShellProvider';

function sameCache(a: CacheInfo | null, b: CacheInfo | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.fromCache === b.fromCache && a.cachedAt === b.cachedAt;
}

function sameMeta(a: StatusMeta | null, b: StatusMeta | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.patch === b.patch &&
    a.version === b.version &&
    a.artifactVersion === b.artifactVersion &&
    a.runId === b.runId &&
    a.region === b.region &&
    a.tier === b.tier &&
    a.window === b.window &&
    a.updatedAt === b.updatedAt &&
    a.gameCount === b.gameCount &&
    a.newPatchAnalyzing === b.newPatchAnalyzing &&
    a.fetchedAt === b.fetchedAt &&
    a.season === b.season
  );
}

function sameStatus(a: StatusInput, b: StatusInput): boolean {
  return (
    !!a.loading === !!b.loading &&
    (a.error ?? null) === (b.error ?? null) &&
    sameCache(a.cache ?? null, b.cache ?? null) &&
    sameMeta(a.meta ?? null, b.meta ?? null) &&
    !!a.local === !!b.local &&
    (a.label ?? '') === (b.label ?? '')
  );
}

export function usePageStatus(status: StatusInput): void {
  const { setStatus } = useShell();
  const lastRef = useRef<StatusInput | null>(null);
  const loading = !!status.loading;
  const error = status.error ?? null;
  const cache = status.cache ?? null;
  const meta = status.meta ?? null;
  const local = !!status.local;
  const label = status.label ?? '';

  useLayoutEffect(() => {
    const next: StatusInput = { loading, error, cache, meta, local, label };
    const last = lastRef.current;
    if (last && sameStatus(last, next)) return;
    lastRef.current = next;
    setStatus(next);
  }, [setStatus, loading, error, cache, meta, local, label]);
}

export function useRegisterRefresh(handler: RefreshHandler | null): void {
  const { registerRefresh } = useShell();
  const handlerRef = useRef<RefreshHandler | null>(handler);
  handlerRef.current = handler;
  const active = typeof handler === 'function';

  useLayoutEffect(() => {
    if (!active) {
      registerRefresh(null);
      return;
    }
    registerRefresh(() => handlerRef.current?.());
    return () => {
      registerRefresh(null);
    };
  }, [active, registerRefresh]);
}
