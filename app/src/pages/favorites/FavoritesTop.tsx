import { Button, Segmented } from '../../components/ui';

export interface FavoritesTopProps {
  section: 'bigData' | 'myPlans';
  bigCount: number;
  myCount: number;
  planEdit?: boolean;
  editingPlanId?: string | null;
  onSwitchSection: (section: 'bigData' | 'myPlans') => void;
  onCreate: () => void;
  onBack?: () => void;
}

/** 收藏页顶部：分段 + 创建入口；方案编辑时显示返回按钮。 */
export function FavoritesTop({
  section,
  bigCount,
  myCount,
  planEdit = false,
  onSwitchSection,
  onCreate,
  onBack,
}: FavoritesTopProps) {
  if (planEdit) {
    return (
      <div className="fav-top fav-top-edit">
        <Button size="sm" className="detail-back" title="返回" onClick={onBack}>
          返回
        </Button>
      </div>
    );
  }

  return (
    <div className="fav-top">
      <Segmented
        ariaLabel="收藏分区"
        value={section}
        onChange={(key) => {
          if (key === 'bigData' || key === 'myPlans') onSwitchSection(key);
        }}
        items={[
          { key: 'bigData', label: '大数据收藏', count: bigCount },
          { key: 'myPlans', label: '我的创建', count: myCount },
        ]}
      />
      <Button variant="primary" size="sm" className="fav-create-btn" onClick={onCreate}>
        + 创建
      </Button>
    </div>
  );
}
