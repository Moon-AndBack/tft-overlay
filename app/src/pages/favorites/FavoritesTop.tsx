import { Segmented } from '../../components/ui';

export interface FavoritesTopProps {
  /** 我的收藏数量（与旧 favoritesTopHtml 一致：收藏条目数） */
  count: number;
  view: 'list' | 'compare';
  onSwitch: (view: 'list' | 'compare') => void;
}

/** 收藏 / 对比视图顶部切换（.fav-top > Segmented）。 */
export function FavoritesTop({ count, view, onSwitch }: FavoritesTopProps) {
  return (
    <div className="fav-top">
      <Segmented
        ariaLabel="收藏与对比"
        value={view}
        onChange={(key) => {
          if (key === 'list' || key === 'compare') onSwitch(key);
        }}
        items={[
          { key: 'list', label: '我的收藏', count },
          { key: 'compare', label: '阵容对比' },
        ]}
      />
    </div>
  );
}
