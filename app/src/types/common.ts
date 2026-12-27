/**
 * 跨模块共享的契约类型（字段以 docs/api-contract.md 为准，含 v1.1 追加字段）。
 * 本目录只包含类型定义，不产生任何运行时代码。
 */

/** 通用缓存信息：除收藏命令外，每个 opgg_* 命令成功时都带 cache。 */
export interface CacheInfo {
  /** true = 本次直连抓取/解析失败，回退到本地缓存（仅用于提示，不算错误） */
  fromCache: boolean;
  /** 缓存写入时间（ISO 8601 UTC）；无缓存写入时为 null */
  cachedAt: string | null;
}

/** 强化符文 / 装备图鉴等只读模块的轻量 meta。 */
export interface SimpleMeta {
  /** 源站补丁号；无独立补丁字段时为 null（前端可回退显示 version） */
  patch: string | null;
  /** 数据版本（如 "19.2"） */
  version: string | null;
  /** 数据更新时间（ISO 8601）；源站未提供则为 null */
  updatedAt: string | null;
}

/** 英雄列表 / 英雄详情命令的 meta。 */
export interface ChampionMeta {
  /** 源站补丁号，无则为 null */
  patch: string | null;
  /** op.gg context.version（如 "19.1c"） */
  version: string | null;
  /** 实际使用的地区，默认 "global" */
  region: string;
  /** 数据更新时间（ISO 8601）；源站未提供则为 null */
  updatedAt: string | null;
}

/** 单个可选补丁（opgg_comps.meta.patches[] 条目）。 */
export interface CompPatchOption {
  /** 展示用补丁号，如 "19.2" */
  patch: string;
  /** op.gg 补丁 version（作为 opgg_comps 的 version 参数） */
  version: string | null;
  /** 快照 runId（作为 opgg_comps 的 runId 参数） */
  runId: string | null;
  /** 是否为当前最新补丁 */
  active: boolean;
}

/** 阵容列表 / 阵容详情命令的 meta。 */
export interface CompsMeta {
  /** generation.patch，如 "19.2" */
  patch: string | null;
  /** generation.artifactVersion，如 "set19-v48" */
  artifactVersion: string | null;
  /** generation.runId，如 "20261216T201110Z" */
  runId: string | null;
  /** 快照生成时间（ISO 8601 UTC）；无法解析则 null */
  updatedAt: string | null;
  /** 解析后的 region */
  region: string;
  /** 解析后的 tier */
  tier: string;
  /** 解析后的 window */
  window: string;
  /** 样本对局总数；源数据缺失则 null */
  gameCount: number | null;
  /** 新补丁是否仍在分析中；缺失按 false */
  newPatchAnalyzing: boolean;
  /** 可选补丁列表（后端追加字段；缺失/null 时前端只提供「最新补丁」） */
  patches?: CompPatchOption[] | null;
}

/** 装备 / 合成所需基础件引用（已由后端展开为对象）。 */
export interface ItemRef {
  key: string;
  name: string;
  imageUrl: string;
}

/** 阵容 / 英雄分级键：OP 为 S 之上的最高档。 */
export type TierKey = 'OP' | 'S' | 'A' | 'B' | 'C' | 'D';

/** 羁绊样式（Trait.style 原始值为 string，这里列出已知取值）。 */
export type TraitStyle = 'bronze' | 'silver' | 'gold' | 'prismatic' | 'unique';

/** 单位源 role 取值（Unit.role 为 string，这里列出已知取值）。 */
export type RoleKey = 'carry' | 'tank' | 'cap' | 'other';

/**
 * 阵容页筛选条件：region / tier / window 为补齐默认值并 trim 后的字符串；
 * version / runId 为选中的历史补丁（成对使用，缺省或空串 = 最新补丁，不传后端）。
 */
export interface CompFilters {
  region: string;
  tier: string;
  window: string;
  /** 选中补丁的 op.gg version；'' = 最新补丁 */
  version?: string;
  /** 选中补丁的 runId；'' = 最新补丁 */
  runId?: string;
}

/** 解锁条件列表（v1.1 追加：后端已归一化为去空白后的非空字符串数组）。 */
export type UnlockList = string[];

/**
 * 状态栏 / 标题栏指示器可消费的 meta 宽松视图。
 * CompsMeta / SimpleMeta / ChampionMeta / ItemStatsMeta 等均可结构赋值给它。
 */
export interface StatusMeta {
  patch?: string | null;
  version?: string | null;
  artifactVersion?: string | null;
  runId?: string | null;
  region?: string | null;
  tier?: string | null;
  window?: string | null;
  updatedAt?: string | null;
  gameCount?: number | null;
  newPatchAnalyzing?: boolean | null;
  /** 历史响应 meta.fetchedAt（可选，仅缓存时间回退展示用） */
  fetchedAt?: string | null;
  /** ItemStatsMeta.season */
  season?: number | null;
}
