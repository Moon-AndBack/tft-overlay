import { forwardRef, Fragment, useImperativeHandle } from 'react';
import type { ReactNode } from 'react';
import type { Item, ItemRef } from '../../types';
import { asArray, asText } from '../../lib/format';
import { sanitizeGameText } from '../../lib/gameText';
import { categoryLabel, itemsUsingComponent, normCategory } from './itemCraftLogic';
import { useItemDetail } from '../../state/hooks/useItemDetail';
import { SafeImg, SectionTitle, Tag } from '../../components/ui';
import { ItemChampionsSection } from './ItemChampionsSection';

export interface ItemDetailViewProps {
  detailKey: string;
  /** 当前筛选快照的 region / tier（由 ItemsPage 透传） */
  region: string;
  tier: string;
  item: Item;
  itemByKey: Map<string, Item>;
  finished: readonly Item[];
  onOpenItem: (key: string) => void;
}

export interface ItemDetailHandle {
  reload: () => Promise<void>;
}

/** 装备详情主体：头卡 / 描述 / 配方 / 适配英雄（op.gg 装备详情）/ 散件关联成装。 */
export const ItemDetailView = forwardRef<ItemDetailHandle, ItemDetailViewProps>(
  function ItemDetailView({ detailKey, region, tier, item, itemByKey, finished, onOpenItem }, ref) {
    const detail = useItemDetail(detailKey, { region, tier }, '加载装备详情失败：');
    useImperativeHandle(ref, () => ({ reload: () => detail.reload() }), [detail.reload]);

    const name = asText(item.name) || '未命名装备';
    const refs = asArray<ItemRef | null | undefined>(item.components);
    const isComp = normCategory(item.category) === 'component';
    const desc = sanitizeGameText(asText(item.description));

    let statusTag: ReactNode;
    if (item.isUncraftable) statusTag = <Tag variant="warn">不可合成</Tag>;
    else if (refs.length) statusTag = <Tag variant="standard">可合成</Tag>;
    else if (isComp) statusTag = <Tag>基础散件</Tag>;
    else statusTag = <Tag>无配方</Tag>;

    const recipeMeta = item.isUncraftable
      ? '不可合成'
      : refs.length
        ? `${refs.length} 件散件`
        : isComp
          ? '基础散件'
          : '无配方';

    let recipeBody: ReactNode;
    if (refs.length) {
      recipeBody = (
        <>
          <div className="item-recipe-row">
            {refs.map((ref, index) => {
              const refKey = asText(ref && ref.key);
              const known = !!refKey && itemByKey.has(refKey);
              const knownItem = known ? itemByKey.get(refKey) ?? null : null;
              const rname =
                asText(ref && ref.name) || (knownItem && asText(knownItem.name)) || '基础装备';
              const imgUrl = (ref && ref.imageUrl) || (knownItem && knownItem.imageUrl) || '';
              const inner = (
                <>
                  <SafeImg src={imgUrl} alt={rname} className="item-recipe-icon" />
                  <span className="item-recipe-name">{rname}</span>
                </>
              );
              return (
                <Fragment key={`${refKey}-${index}`}>
                  {index > 0 ? (
                    <span className="item-recipe-op" aria-hidden="true">
                      +
                    </span>
                  ) : null}
                  {known ? (
                    <button
                      type="button"
                      className="item-recipe-part"
                      title={`查看 ${rname}`}
                      onClick={() => onOpenItem(refKey)}
                    >
                      {inner}
                    </button>
                  ) : (
                    <span className="item-recipe-part">{inner}</span>
                  )}
                </Fragment>
              );
            })}
          </div>
          <div className="item-recipe-note muted">
            由 {refs.length} 件基础装备合成（点配方散件可查看其详情）。
          </div>
        </>
      );
    } else if (item.isUncraftable) {
      recipeBody = <div className="item-recipe-note muted">该装备不可合成（isUncraftable）。</div>;
    } else if (isComp) {
      recipeBody = (
        <div className="item-recipe-note muted">基础散件：可与另一件基础散件合成成装。</div>
      );
    } else {
      recipeBody = <div className="item-recipe-note muted">暂无配方数据。</div>;
    }

    const related = isComp ? itemsUsingComponent(finished, item.key) : [];
    const relatedSection = isComp ? (
      <section className="detail-section card-soft item-related-section">
        <SectionTitle title="由它合成的成装" meta={`${related.length} 件`} />
        {related.length ? (
          <div className="item-related-list">
            {related.map((it, index) => {
              const rname = asText(it.name) || '成装';
              const rkey = asText(it.key);
              return (
                <button
                  key={rkey || index}
                  type="button"
                  className="item-related-row"
                  onClick={() => onOpenItem(rkey)}
                >
                  <SafeImg src={it.imageUrl} alt={rname} className="item-mini-icon" />
                  <span className="item-related-name">{rname}</span>
                  <span className="item-row-arrow" aria-hidden="true">
                    ›
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="muted">暂无由该散件合成的成装。</div>
        )}
      </section>
    ) : null;

    return (
      <div className="item-detail">
        <section className="card item-detail-hero">
          <div className="item-detail-head">
            <SafeImg src={item.imageUrl} alt={name} className="item-detail-icon" />
            <div className="item-detail-title">
              <h2 className="detail-title">{name}</h2>
              <div className="item-detail-tags">
                <Tag variant="role">{categoryLabel(item.category)}</Tag>
                {statusTag}
              </div>
            </div>
          </div>
          <div className="item-detail-block">
            <SectionTitle title="描述" />
            {desc ? (
              <div className="item-detail-desc selectable">{desc}</div>
            ) : (
              <div className="muted">暂无描述</div>
            )}
          </div>
        </section>
        <section className="detail-section card-soft item-recipe-section">
          <SectionTitle title="配方" meta={recipeMeta} />
          {recipeBody}
        </section>
        <ItemChampionsSection
          itemKey={detailKey}
          loading={detail.loading}
          error={detail.error}
          data={detail.data}
          onRetry={() => {
            void detail.reload();
          }}
        />
        {relatedSection}
      </div>
    );
  },
);
