import { Fragment } from 'react';
import type { ItemRef } from '../../types';
import { asArray, asText } from '../../lib/format';
import { SafeImg } from '../../components/ui';

export interface ItemRecipeIconsProps {
  components: readonly (ItemRef | null | undefined)[] | null | undefined;
}

/** 配方散件小图标行（散件图标 + 加号，对齐旧 recipeInlineHtml 输出 .item-mini-icon / .recipe-plus）。 */
export function ItemRecipeIcons({ components }: ItemRecipeIconsProps) {
  const refs = asArray<ItemRef | null | undefined>(components);
  if (!refs.length) return null;
  return (
    <>
      {refs.map((ref, index) => {
        const name = asText(ref && ref.name) || '散件';
        return (
          <Fragment key={index}>
            {index > 0 ? (
              <span className="recipe-plus" aria-hidden="true">
                +
              </span>
            ) : null}
            <SafeImg src={ref && ref.imageUrl} alt={name} className="item-mini-icon" />
          </Fragment>
        );
      })}
    </>
  );
}
