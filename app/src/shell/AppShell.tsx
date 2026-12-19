/**
 * 应用壳：标题栏 + Tauri 降级横幅 + 页面容器（Error Boundary）+ 全局错误提示。
 */
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Button, GlobalTooltip } from '../components/ui';
import { isTauriRuntime } from '../api';
import { errorMessage } from '../api/errors';
import { buildStatusView } from '../lib/statusModel';
import { PAGE_COMPONENTS } from '../pages/registry';
import { useToast } from '../state/toast/ToastProvider';
import { useShell } from '../state/shell/ShellProvider';
import { TauriBanner } from './TauriBanner';
import { TitleBar } from './TitleBar';
import type { PageId } from './nav';
import { pageTransitionDirection } from './pageTransition';
import type { PageTransitionDirection } from './pageTransition';
import { useWindowChrome } from './useWindowChrome';

const IGNORED_ERROR_FRAGMENTS = ['Loading chunk', 'Loading CSS chunk', 'Failed to fetch'];

interface PageErrorBoundaryProps {
  children: ReactNode;
  onError: (error: unknown) => void;
  onRetry: () => void;
}

interface PageErrorBoundaryState {
  hasError: boolean;
  error: unknown;
}

class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
  override state: PageErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: unknown): PageErrorBoundaryState {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    this.props.onError(error);
  }

  private readonly handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onRetry();
  };

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="page">
        <div className="page-scroll">
          <div className="state-box state-error" role="alert">
            <div className="state-icon" aria-hidden="true">
              ⚠
            </div>
            <div className="state-title">加载页面失败</div>
            <div className="state-desc">{errorMessage(this.state.error)}</div>
            <Button variant="primary" size="sm" id="page-fallback-retry" onClick={this.handleRetry}>
              重新加载
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

export function AppShell() {
  const { activePage, params, mountKey, status, refreshBusy, navigate, refreshCurrent, setStatus } =
    useShell();
  const {
    pinned,
    collapsed,
    pinBusy,
    autoCollapseEnabled,
    setAutoCollapseEnabled,
    togglePin,
    toggleCollapse,
    expandIfCollapsed,
    close,
  } = useWindowChrome();
  const toast = useToast();
  const [tauriAvailable, setTauriAvailable] = useState<boolean>(() => isTauriRuntime());

  const checkTauri = useCallback((): boolean => {
    const ok = isTauriRuntime();
    setTauriAvailable(ok);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('is-browser', !ok);
    }
    return ok;
  }, []);

  useEffect(() => {
    checkTauri();
    return () => {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('is-browser');
      }
    };
  }, [checkTauri]);

  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
      const msg = errorMessage(event.reason);
      if (msg === '需在 Tauri 应用中运行') {
        checkTauri();
        return;
      }
      toast('发生未处理的错误：' + msg, 'error', 3800);
    };
    const onWindowError = (event: ErrorEvent): void => {
      const target = event.target;
      // 资源加载错误（img/script 等，捕获阶段 target 非 window/document）由各自 onerror 处理，不弹 toast
      if (target && target !== event.currentTarget && target !== document) return;
      if (!event.error && !event.message) return;
      const msg = event.error ? errorMessage(event.error) : String(event.message || '未知错误');
      if (IGNORED_ERROR_FRAGMENTS.some((fragment) => msg.includes(fragment))) return;
      toast('脚本错误：' + msg, 'error', 3800);
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('error', onWindowError, true);
    return () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('error', onWindowError, true);
    };
  }, [checkTauri, toast]);

  const handlePageError = useCallback(
    (error: unknown): void => {
      const msg = errorMessage(error);
      console.error('[TFT] 页面执行出错', error);
      setStatus({ loading: false, error: msg, cache: null, meta: null, local: false, label: '' });
      toast('页面出错：' + msg, 'error', 3600);
    },
    [setStatus, toast],
  );

  const handleRetry = useCallback((): void => {
    navigate(activePage, params);
  }, [activePage, navigate, params]);

  const handleSelect = useCallback(
    (id: PageId): void => {
      void (async () => {
        if (collapsed) {
          const expanded = await expandIfCollapsed();
          if (!expanded) return;
        }
        if (id !== activePage) navigate(id);
      })();
    },
    [activePage, collapsed, expandIfCollapsed, navigate],
  );

  const statusView = useMemo(() => buildStatusView(status), [status]);
  const CurrentPage = PAGE_COMPONENTS[activePage];

  // 页面切换方向：只在 page-root 因 mountKey 变化重建时计算一次并缓存；
  // 之后的数据/状态更新不改变类名，避免 animation-name 变化导致动画重播。
  const prevPageRef = useRef<PageId | null>(null);
  const transitionRef = useRef<{ mountKey: number; direction: PageTransitionDirection }>({
    mountKey: -1,
    direction: 'none',
  });
  if (transitionRef.current.mountKey !== mountKey) {
    transitionRef.current = {
      mountKey,
      direction: pageTransitionDirection(prevPageRef.current, activePage),
    };
    prevPageRef.current = activePage;
  }
  const transitionDirection = transitionRef.current.direction;
  const pageEnterClass =
    transitionDirection === 'none'
      ? 'page-enter'
      : `page-enter page-enter-${transitionDirection}`;

  return (
    <div id="app" className="app">
      <TitleBar
        activePage={activePage}
        statusView={statusView}
        refreshBusy={refreshBusy}
        pinned={pinned}
        collapsed={collapsed}
        pinBusy={pinBusy}
        autoCollapseEnabled={autoCollapseEnabled}
        onAutoCollapseChange={setAutoCollapseEnabled}
        onBeforeOpenSettings={expandIfCollapsed}
        onSelectPage={handleSelect}
        onRefresh={() => {
          void refreshCurrent();
        }}
        onTogglePin={() => {
          void togglePin();
        }}
        onToggleCollapse={() => {
          void toggleCollapse();
        }}
        onClose={() => {
          void close();
        }}
      />
      <TauriBanner visible={!tauriAvailable} />
      <main className="app-main">
        {/* key 随 mountKey 变化重建容器，重新触发进场动画（切页/刷新/错误重试）；
            切页时按导航顺序附加左右方向类（page-enter-left / page-enter-right） */}
        <div id="page-root" className={`page-root ${pageEnterClass}`} key={mountKey}>
          <PageErrorBoundary key={mountKey} onError={handlePageError} onRetry={handleRetry}>
            <CurrentPage params={params} />
          </PageErrorBoundary>
        </div>
      </main>
      <GlobalTooltip />
    </div>
  );
}
