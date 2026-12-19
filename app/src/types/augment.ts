import type { CacheInfo, SimpleMeta } from './common';

/** 强化符文强度档位（后端只输出合法值 OP/S/A/B/C 之一）。 */
export type AugmentOpTier = 'OP' | 'S' | 'A' | 'B' | 'C';

/** 强化符文稀有度（Augment.rarity 原始值为 string，这里列出常见取值）。 */
export type RarityKey = 'silver' | 'gold' | 'prismatic';

/** 强化符文条目（opgg_augments）。 */
export interface Augment {
  key: string;
  name: string;
  /** 保留源文本 */
  description: string;
  /** https URL，缺失 "" */
  imageUrl: string;
  /** 源 metadata tier，通常为 "silver" / "gold" / "prismatic"；缺失 "" */
  rarity: RarityKey | string;
  /** 排行强度档位 */
  opTier: AugmentOpTier;
}

/** opgg_augments 返回。 */
export interface AugmentsResponse {
  augments: Augment[];
  meta: SimpleMeta;
  cache: CacheInfo;
}
