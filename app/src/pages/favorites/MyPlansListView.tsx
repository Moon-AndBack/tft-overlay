/**
 * 收藏页-我的创建列表：模拟器方案（simulator_plans）三态 + 查看/删除。
 */
import type { SimulatorPlanRecord } from '../../types';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { StateBlock } from '../../components/ui/StateBlock';

export interface MyPlansListViewProps {
  plans: readonly SimulatorPlanRecord[];
  loading: boolean;
  error: string | null;
  busyIds: ReadonlySet<string>;
  onRetry: () => void;
  onCreate: () => void;
  onView: (planId: string) => void;
  onDelete: (planId: string) => void;
}

export function MyPlansListView({
  plans,
  loading,
  error,
  busyIds,
  onRetry,
  onCreate,
  onView,
  onDelete,
}: MyPlansListViewProps) {
  if (loading) {
    return (
      <div className="fav-body">
        <StateBlock kind="loading" loadingText="正在读取我的创建…" skeletonCount={2} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="fav-body">
        <StateBlock
          kind="error"
          title="读取我的创建失败"
          description={error}
          actionLabel="重试"
          onAction={onRetry}
        />
      </div>
    );
  }

  if (!plans.length) {
    return (
      <div className="fav-body">
        <div className="state-box state-empty">
          <div className="state-icon" aria-hidden="true">
            ✎
          </div>
          <div className="state-title">还没有创建的阵容方案</div>
          <div className="state-desc">创建阵容并保存为方案，可在这里快速查看和继续编辑。</div>
          <Button variant="primary" size="sm" onClick={onCreate}>
            去创建
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="fav-body">
      <div className="fav-list-summary muted">
        共 <strong>{plans.length}</strong> 个方案 · 点击“查看”在收藏页内打开并继续编辑
      </div>
      <div className="fav-list">
        {plans.map((plan) => {
          const busy = busyIds.has(plan.id);
          const updated = plan.updatedAt ? '更新于 ' + formatDateTime(plan.updatedAt) : '更新时间未知';
          return (
            <article key={plan.id} className="card fav-plan-card" data-plan-id={plan.id}>
              <div className="fav-plan-main">
                <h3 className="comp-name fav-plan-name">{plan.name || '未命名方案'}</h3>
                <div className="fav-saved muted" title={plan.updatedAt || ''}>
                  {updated}
                </div>
              </div>
              <div className="fav-plan-actions">
                <Button
                  variant="ghost"
                  size="xs"
                  title="查看并编辑"
                  onClick={() => onView(plan.id)}
                >
                  查看
                </Button>
                <Button
                  variant="danger-ghost"
                  size="xs"
                  title="删除该方案"
                  disabled={busy}
                  onClick={() => onDelete(plan.id)}
                >
                  {busy ? '删除中…' : '删除'}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
