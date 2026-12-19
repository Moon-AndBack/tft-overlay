/**
 * Riot 富文本图标占位符清洗（源自旧版 util 的 GAME_ICON_LABELS / sanitizeGameText，
 * v1.3 起补齐羁绊简介/档位文案中出现的 5 个属性占位符）。
 * 来源：op.gg 返回的强化符文 description、英雄技能/装备 description、羁绊 description/levels 等字段
 * （如 %i:scaleAP% 法强加成图标、%i:scaleAD% 攻击力加成图标、%i:star% 星级图标）。
 */

/**
 * %i:<name>% → 中文括注映射（键统一小写；<name> 匹配时大小写不敏感）。
 * 未列入本表的 %i:…% 在 sanitizeGameText 中直接去掉。
 */
export const GAME_ICON_LABELS: Readonly<Record<string, string>> = {
  scaleap: '（法强加成）',
  scalead: '（攻击力加成）',
  scalehealth: '（生命值加成）',
  scalearmor: '（护甲加成）',
  scalemr: '（魔抗加成）',
  scaleas: '（攻速加成）',
  scalemana: '（法力值加成）',
  star: '（星级）',
  gold: '（金币）',
  scalecrit: '（暴击加成）',
  scaledr: '（伤害减免）',
  scaleda: '（伤害增幅）',
  scalesv: '（法术吸血）',
  scalecritmult: '（暴击伤害）',
  scalemanaregen: '（法力回复）',
};

/**
 * 清洗 Riot 富文本占位符（op.gg 强化符文 / 英雄技能 / 装备 description）。
 * 仅处理 %i:<name>%：已映射的替换为中文括注，未知的去掉；?、@xxx@、换行、
 * <br> 等其余内容原样保留。纯函数，不做 HTML 转义（调用方仍须 escapeHtml）。
 * 非字符串返回 ''。
 */
export function sanitizeGameText(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text.replace(/%i:([^%]*)%/g, (_match: string, name: string): string => {
    const key = String(name).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(GAME_ICON_LABELS, key) ? GAME_ICON_LABELS[key] : '';
  });
}
