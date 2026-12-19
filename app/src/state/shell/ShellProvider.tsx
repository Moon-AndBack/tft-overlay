/**
 * 壳层全局状态：当前页 / 路由参数 / 重挂载 key / 页面数据状态 / 刷新注册与执行。
 * 行为对齐旧版 navigate / setStatus / refreshCurrent。
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CacheInfo, StatusMeta } from '../../types';
import { errorMessage } from '../../api/errors';
import type { StatusInput } from '../../lib/statusModel';
import { isPageId } from '../../shell/nav';
import type { PageId, PageParams } from '../../shell/nav';
import { useStartupPrefetch } from '../prefetch/startupPrefetch';
import { useToast } from '../toast/ToastProvider';

export type { StatusInput } from '../../lib/statusModel';

/** 标题栏状态点所需的数据状态：拉取中 / 成功（含缓存回退）/ 失败。 */
export type PageDataState = 'idle' | 'loading' | 'success' | 'error';

export interface ShellStatus {
  loading: boolean;
  error: string | null;
  cache: CacheInfo | null;
  meta: StatusMeta | null;
  local: boolean;
  label: string;
}

export type RefreshHandler = () => Promise<void> | void;

export interface ShellContextValue {
  activePage: PageId;
  params: PageParams;
  mountKey: number;
  status: ShellStatus;
  /** 由 status 派生：loading > error > success（cache/local/label） > idle；供标题栏状态点使用。 */
  dataState: PageDataState;
  refreshBusy: boolean;
  navigate: (id: string, params?: PageParams) => boolean;
  refreshCurrent: () => Promise<void>;
  setStatus: (partial: StatusInput) => ShellStatus;
  registerRefresh: (handler: RefreshHandler | null) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

function createIdleStatus(): ShellStatus {
  return { loading: false, error: null, cache: null, meta: null, local: false, label: '' };
}

function hasOwn(partial: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(partial, key);
}

/**
 * 状态点数据模型：拉取中 → loading；失败 → error；有数据（实时 / 缓存回退 / 本地） → success。
 * 缓存回退（fromCache）不算错误。
 */
function deriveDataState(status: ShellStatus): PageDataState {
  if (status.loading) return 'loading';
  if (status.error) return 'error';
  if (status.cache !== null || status.local || status.label !== '') return 'success';
  return 'idle';
}

function mergeStatus(prev: ShellStatus, partial: StatusInput | null | undefined): ShellStatus {
  if (!partial || typeof partial !== 'object') return { ...prev };
  const next: ShellStatus = { ...prev };
  if (hasOwn(partial, 'loading')) next.loading = !!partial.loading;
  if (hasOwn(partial, 'error')) next.error = partial.error ? String(partial.error) : null;
  if (hasOwn(partial, 'cache')) {
    next.cache = partial.cache && typeof partial.cache === 'object' ? partial.cache : null;
  }
  if (hasOwn(partial, 'meta')) {
    next.meta = partial.meta && typeof partial.meta === 'object' ? partial.meta : null;
  }
  if (hasOwn(partial, 'local')) next.local = !!partial.local;
  if (hasOwn(partial, 'label')) next.label = partial.label ? String(partial.label) : '';
  return next;
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  // 启动静默预取（仅 Tauri 运行时实际发请求；不阻塞渲染、不弹 toast、不改页面状态）
  useStartupPrefetch();
  const [activePage, setActivePage] = useState<PageId>('comps');
  const [params, setParams] = useState<PageParams>({});
  const [mountKey, setMountKey] = useState(0);
  const [status, setStatusState] = useState<ShellStatus>(createIdleStatus);
  const [refreshBusy, setRefreshBusy] = useState(false);

  const statusRef = useRef(status);
  const refreshHandlerRef = useRef<RefreshHandler | null>(null);
  const refreshBusyRef = useRef(false);
  const navTokenRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const resetStatus = useCallback((): void => {
    const idle = createIdleStatus();
    statusRef.current = idle;
    setStatusState(idle);
  }, []);

  const setStatus = useCallback((partial: StatusInput): ShellStatus => {
    const next = mergeStatus(statusRef.current, partial);
    statusRef.current = next;
    setStatusState(next);
    return { ...next };
  }, []);

  const navigate = useCallback(
    (id: string, nextParams?: PageParams): boolean => {
      if (!isPageId(id)) {
        toast('页面不存在：' + String(id), 'error', 2600);
        return false;
      }
      navTokenRef.current += 1;
      refreshHandlerRef.current = null;
      setActivePage(id);
      setParams(nextParams && typeof nextParams === 'object' ? { ...nextParams } : {});
      setMountKey((key) => key + 1);
      resetStatus();
      return true;
    },
    [resetStatus, toast],
  );

  const registerRefresh = useCallback((handler: RefreshHandler | null): void => {
    refreshHandlerRef.current = typeof handler === 'function' ? handler : null;
  }, []);

  const refreshCurrent = useCallback(async (): Promise<void> => {
    if (refreshBusyRef.current) return;
    const handler = refreshHandlerRef.current;
    if (!handler) {
      navTokenRef.current += 1;
      refreshHandlerRef.current = null;
      setMountKey((key) => key + 1);
      resetStatus();
      return;
    }
    refreshBusyRef.current = true;
    setRefreshBusy(true);
    const token = navTokenRef.current;
    try {
      await handler();
    } catch (err) {
      const message = errorMessage(err);
      if (mountedRef.current) {
        toast('刷新失败：' + message, 'error', 3600);
        if (token === navTokenRef.current) {
          const next: ShellStatus = {
            loading: false,
            error: message,
            cache: null,
            meta: null,
            local: false,
            label: '',
          };
          statusRef.current = next;
          setStatusState(next);
        }
      }
    } finally {
      refreshBusyRef.current = false;
      if (mountedRef.current) setRefreshBusy(false);
    }
  }, [resetStatus, toast]);

  const dataState = useMemo<PageDataState>(() => deriveDataState(status), [status]);

  const value = useMemo<ShellContextValue>(
    () => ({
      activePage,
      params,
      mountKey,
      status,
      dataState,
      refreshBusy,
      navigate,
      refreshCurrent,
      setStatus,
      registerRefresh,
    }),
    [
      activePage,
      params,
      mountKey,
      status,
      dataState,
      refreshBusy,
      navigate,
      refreshCurrent,
      setStatus,
      registerRefresh,
    ],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell 必须在 ShellProvider 内使用');
  return ctx;
}
