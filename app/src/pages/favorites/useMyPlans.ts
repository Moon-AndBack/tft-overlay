/**
 * 我的创建（模拟器方案）数据：加载 / 删除 / 刷新，带竞态与卸载安全。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SimulatorPlanRecord } from '../../types';
import { simulatorPlanDelete, simulatorPlanList } from '../../api/simulator';
import { errorMessage } from '../../api/errors';
import { useToast } from '../../state/toast/ToastProvider';

export interface MyPlansData {
  plans: readonly SimulatorPlanRecord[];
  loading: boolean;
  error: string | null;
  loaded: boolean;
  busyIds: ReadonlySet<string>;
  reloadPlans: (options?: { force?: boolean }) => Promise<void>;
  deletePlan: (id: string) => Promise<void>;
}

export function useMyPlans(): MyPlansData {
  const toast = useToast();
  const [plans, setPlans] = useState<SimulatorPlanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());

  const mountedRef = useRef(true);
  const seqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reloadPlans = useCallback(async (): Promise<void> => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await simulatorPlanList();
      if (!mountedRef.current || seq !== seqRef.current) return;
      setPlans(Array.isArray(list) ? list : []);
      setLoaded(true);
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== seqRef.current) return;
      const msg = errorMessage(err);
      setError(msg);
      setLoading(false);
      toast('读取我的创建失败：' + msg, 'error', 3400);
    }
  }, [toast]);

  const deletePlan = useCallback(
    async (id: string): Promise<void> => {
      if (!id || busyIds.has(id)) return;
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      try {
        const list = await simulatorPlanDelete({ id });
        if (!mountedRef.current) return;
        setPlans(Array.isArray(list) ? list : []);
        setLoaded(true);
        toast('已删除方案', 'success', 1800);
      } catch (err) {
        if (mountedRef.current) {
          toast('删除方案失败：' + errorMessage(err), 'error', 3400);
        }
      } finally {
        if (mountedRef.current) {
          setBusyIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }
      }
    },
    [busyIds, toast],
  );

  return { plans, loading, error, loaded, busyIds, reloadPlans, deletePlan };
}
