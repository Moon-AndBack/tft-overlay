/**
 * 界面展示用 code → 中文标签映射（纯函数，不依赖 React / DOM）。
 *
 * 约定：
 * - API 参数与数据字段仍使用原始英文 code（region / tier / window / category / rarity）；
 *   仅展示层调用这里的中文标签。
 * - 评级字母（S/A/B/C/D、OP 等）、opTier（OP/S/A/B/C）与 #rank 数字不是“名字”，不在此转换。
 * - 已知值大小写不敏感、忽略首尾空白；未知非空原样（trim 后）回退；空 / 非法返回 ''。
 */

/** availableTiers 的 11 档单段位 → 中文（另含 ALL 与 X+ 形式，见 tierLabel）。 */
const TIER_BASE_LABELS: Readonly<Record<string, string>> = {
  IRON: '黑铁',
  BRONZE: '青铜',
  SILVER: '白银',
  GOLD: '黄金',
  PLATINUM: '铂金',
  EMERALD: '翡翠',
  DIAMOND: '钻石',
  MASTER: '大师',
  GRANDMASTER: '宗师',
  CHALLENGER: '王者',
  UNRANKED: '未定级',
};

/** X+ 形式（如 PLATINUM+ → 铂金+）：按 11 档单段位规则生成；未知 X+ 原样回退。 */
const TIER_PLUS_LABELS: Readonly<Record<string, string>> = {
  IRON: '黑铁+',
  BRONZE: '青铜+',
  SILVER: '白银+',
  GOLD: '黄金+',
  PLATINUM: '铂金+',
  EMERALD: '翡翠+',
  DIAMOND: '钻石+',
  MASTER: '大师+',
  GRANDMASTER: '宗师+',
  CHALLENGER: '王者+',
  UNRANKED: '未定级+',
};

/** availableRegions 的 16 个区域 → 中文。 */
const REGION_LABELS: Readonly<Record<string, string>> = {
  global: '全球',
  kr: '韩服',
  na: '美服',
  euw: '欧服',
  eune: '东欧服',
  jp: '日服',
  tw: '台服',
  vn: '越南服',
  sg: '新加坡服',
  br: '巴西服',
  lan: '拉美北',
  las: '拉美南',
  me: '中东',
  oce: '大洋洲',
  ru: '俄罗斯',
  tr: '土耳其',
};

/** 时间窗 code（小时）→ 中文（与筛选下拉选项一致）。 */
const WINDOW_LABELS: Readonly<Record<string, string>> = {
  '24': '近 1 天',
  '48': '近 2 天',
  '72': '近 3 天',
};

/** 装备类别 code → 中文（与图鉴 / 出装排行 / 英雄出装类别文案一致）。 */
const ITEM_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  core: '成装',
  artifact: '神器',
  radiant: '光明装备',
  support: '辅助装备',
  emblem: '纹章',
  component: '基础装备',
  synergy: '羁绊装备',
  misc: '其他',
};

/** 强化符文稀有度 code → 中文（与强化符文页一致）。 */
const RARITY_LABELS: Readonly<Record<string, string>> = {
  gold: '黄金',
  silver: '白银',
  prismatic: '棱彩',
};

/** 原始 code 归一：字符串 / 有限数字 → trim 后文本；空、NaN、对象等 → ''。 */
function rawText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** 仅查自有属性，避免 'constructor' / '__proto__' 等命中原型链。 */
function lookup(map: Readonly<Record<string, string>>, key: string): string {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : '';
}

/** 段位 code → 中文：ALL → 全部段位；X+ → 铂金+ 等；单段位 → 铂金 / 钻石 / 王者… */
export function tierLabel(tier: unknown): string {
  const raw = rawText(tier);
  if (!raw) return '';
  const upper = raw.toUpperCase();
  if (upper === 'ALL') return '全部段位';
  if (upper.endsWith('+')) {
    return lookup(TIER_PLUS_LABELS, upper.slice(0, -1)) || raw;
  }
  return lookup(TIER_BASE_LABELS, upper) || raw;
}

/** 区域 code → 中文：global → 全球；kr → 韩服；未知非空原样回退。 */
export function regionLabel(region: unknown): string {
  const raw = rawText(region);
  if (!raw) return '';
  return lookup(REGION_LABELS, raw.toLowerCase()) || raw;
}

/** 时间窗 code → 中文：24/48/72（数字或字符串）→ 近 1/2/3 天；未知原样回退。 */
export function windowLabel(win: unknown): string {
  const raw = rawText(win);
  if (!raw) return '';
  return lookup(WINDOW_LABELS, raw) || raw;
}

/** 装备类别 code → 中文：core → 成装；support → 辅助装备；未知非空原样回退。 */
export function itemCategoryLabel(cat: unknown): string {
  const raw = rawText(cat);
  if (!raw) return '';
  return lookup(ITEM_CATEGORY_LABELS, raw.toLowerCase()) || raw;
}

/** 强化符文稀有度 code → 中文：gold → 黄金 / silver → 白银 / prismatic → 棱彩；未知原样。 */
export function rarityLabel(rarity: unknown): string {
  const raw = rawText(rarity);
  if (!raw) return '';
  return lookup(RARITY_LABELS, raw.toLowerCase()) || raw;
}
