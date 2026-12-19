import type { Comp } from './comp';

/** 收藏条目：保存时传入的完整 comp 快照 + 保存/更新时间。 */
export interface FavoriteEntry {
  comp: Comp;
  /** 本次保存/更新时间的 ISO 8601 UTC 字符串，如 "2026-12-17T08:00:00.000Z" */
  savedAt: string;
}

/** favorites_list / favorites_save / favorites_remove 返回。 */
export interface FavoritesResponse {
  favorites: FavoriteEntry[];
}
