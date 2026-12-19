/**
 * 收藏命令封装（favorites_list / favorites_save / favorites_remove）。
 */
import type { Comp, FavoritesResponse } from '../types';
import { invoke } from './client';

/** 收藏列表：favorites_list → { favorites } */
export function favoritesList(): Promise<FavoritesResponse> {
  return invoke<FavoritesResponse>('favorites_list');
}

/** 保存/更新收藏：favorites_save { comp } → { favorites } */
export function favoritesSave(comp: Comp): Promise<FavoritesResponse> {
  return invoke<FavoritesResponse>('favorites_save', { comp });
}

/** 移除收藏：favorites_remove { id } → { favorites } */
export function favoritesRemove(id: string): Promise<FavoritesResponse> {
  return invoke<FavoritesResponse>('favorites_remove', { id: typeof id === 'string' ? id : '' });
}
