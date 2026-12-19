import { describe, expect, it } from 'vitest';
import {
  asArray,
  asNumber,
  asText,
  clamp,
  compactNum,
  fixed,
  formatDateTime,
  int,
  pct,
  roleLabel,
  roleText,
  starText,
  timeAgo,
} from './format';

describe('format 基础容错', () => {
  it('asArray 仅接受数组并保留引用', () => {
    const list = [1, 2];
    expect(asArray(list)).toBe(list);
    expect(asArray(null)).toEqual([]);
    expect(asArray(undefined)).toEqual([]);
    expect(asArray('abc')).toEqual([]);
    expect(asArray({ length: 1 })).toEqual([]);
  });

  it('asText 只接受字符串与有限数字', () => {
    expect(asText(' 中文 ')).toBe(' 中文 ');
    expect(asText(12)).toBe('12');
    expect(asText(-0.5)).toBe('-0.5');
    expect(asText(0)).toBe('0');
    expect(asText(NaN)).toBe('');
    expect(asText(Infinity)).toBe('');
    expect(asText(null)).toBe('');
    expect(asText(undefined)).toBe('');
    expect(asText(true)).toBe('');
  });

  it('asNumber 支持数字字符串与 fallback 边界', () => {
    expect(asNumber(3.5)).toBe(3.5);
    expect(asNumber(0)).toBe(0);
    expect(asNumber(NaN)).toBe(0);
    expect(asNumber(Infinity, -1)).toBe(-1);
    expect(asNumber(NaN, 9)).toBe(9);
    expect(asNumber(' 2.5 ')).toBe(2.5);
    expect(asNumber('0x10', 0)).toBe(16);
    expect(asNumber('1e3', 0)).toBe(1000);
    expect(asNumber('   ', 5)).toBe(5);
    expect(asNumber('abc', 7)).toBe(7);
    expect(asNumber('Infinity', 4)).toBe(4);
    expect(asNumber(null, 6)).toBe(6);
    expect(asNumber(undefined, 8)).toBe(8);
    expect(asNumber(true, 3)).toBe(3);
    expect(asNumber('2', -1)).toBe(2);
  });

  it('clamp 处理非有限数与越界', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp('5', 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(30, 0, 10)).toBe(10);
    expect(clamp('abc', 2, 8)).toBe(2);
    expect(clamp(NaN, 2, 8)).toBe(2);
    expect(clamp(Infinity, 2, 8)).toBe(2);
    expect(clamp(undefined, 3, 8)).toBe(3);
    expect(clamp(null, 3, 8)).toBe(3);
  });
});

describe('format 数值展示', () => {
  it('fixed 固定小数位与缺失值', () => {
    expect(fixed(1.234, 2)).toBe('1.23');
    expect(fixed(1.2)).toBe('1.20');
    expect(fixed('5', 1)).toBe('5.0');
    expect(fixed(0)).toBe('0.00');
    expect(fixed(-1.005, 1)).toBe('-1.0');
    expect(fixed(null)).toBe('—');
    expect(fixed(undefined)).toBe('—');
    expect(fixed('')).toBe('—');
    expect(fixed('abc')).toBe('—');
    expect(fixed(NaN)).toBe('—');
    expect(fixed(Infinity)).toBe('—');
  });

  it('pct 0..1 小数转百分比', () => {
    expect(pct(0.1099)).toBe('10.99%');
    expect(pct('0.5')).toBe('50.00%');
    expect(pct(0)).toBe('0.00%');
    expect(pct(-0.1)).toBe('-10.00%');
    expect(pct(0.12345, 1)).toBe('12.3%');
    expect(pct(null)).toBe('—');
    expect(pct(undefined)).toBe('—');
    expect(pct('')).toBe('—');
    expect(pct(NaN)).toBe('—');
    expect(pct('abc')).toBe('—');
  });

  it('int 四舍五入并加千分位', () => {
    expect(int(1234.6)).toBe('1,235');
    expect(int(0)).toBe('0');
    expect(int('1000')).toBe('1,000');
    expect(int(-1234)).toBe('-1,234');
    expect(int(null)).toBe('—');
    expect(int(undefined)).toBe('—');
    expect(int('')).toBe('—');
    expect(int(NaN)).toBe('—');
    expect(int(Infinity)).toBe('—');
  });

  it('compactNum 万/亿紧凑展示', () => {
    expect(compactNum(9999)).toBe('9,999');
    expect(compactNum(10000)).toBe('1万');
    expect(compactNum(12345)).toBe('1.2万');
    expect(compactNum(-12345)).toBe('-1.2万');
    expect(compactNum(100000000)).toBe('1亿');
    expect(compactNum(123456789)).toBe('1.2亿');
    expect(compactNum('10000')).toBe('1万');
    expect(compactNum(null)).toBe('—');
    expect(compactNum(undefined)).toBe('—');
    expect(compactNum('')).toBe('—');
    expect(compactNum(NaN)).toBe('—');
  });

  it('starText 夹取 1..3 星', () => {
    expect(starText(1)).toBe('★');
    expect(starText(2)).toBe('★★');
    expect(starText(3)).toBe('★★★');
    expect(starText(4)).toBe('★★★');
    expect(starText(2.9)).toBe('★★');
    expect(starText('2')).toBe('★★');
    expect(starText(0)).toBe('★');
    expect(starText(-2)).toBe('★');
    expect(starText(null)).toBe('★');
    expect(starText(undefined)).toBe('★');
    expect(starText('abc')).toBe('★');
  });

  it('roleLabel 完整角色中文映射（大小写/空白不敏感）', () => {
    // 旧版单位 role 保持既有语义
    expect(roleLabel('carry')).toBe('核心输出');
    expect(roleLabel(' TANK ')).toBe('前排坦克');
    expect(roleLabel('cap')).toBe('功能位');
    expect(roleLabel('other')).toBe('其他');
    // 英雄职业 role（缓存枚举到的全部 13 个真实取值）
    expect(roleLabel('APCarry')).toBe('魔法射手');
    expect(roleLabel('APCaster')).toBe('魔法术士');
    expect(roleLabel('ADCarry')).toBe('物理射手');
    expect(roleLabel('ADCaster')).toBe('物理术士');
    expect(roleLabel('APTank')).toBe('魔法坦克');
    expect(roleLabel('ADTank')).toBe('物理坦克');
    expect(roleLabel('APFighter')).toBe('魔法战士');
    expect(roleLabel('ADFighter')).toBe('物理战士');
    expect(roleLabel('APReaper')).toBe('魔法刺客');
    expect(roleLabel('ADReaper')).toBe('物理刺客');
    expect(roleLabel('APSpecialist')).toBe('魔法专精');
    expect(roleLabel('ADSpecialist')).toBe('物理专精');
    expect(roleLabel('HSpecialist')).toBe('混合专精');
    // 通用职业
    expect(roleLabel('Support')).toBe('辅助');
    expect(roleLabel('ADSupport')).toBe('物理辅助');
    expect(roleLabel('APSupport')).toBe('魔法辅助');
    // 大小写 / 空白变体均命中
    expect(roleLabel('APCASTER')).toBe('魔法术士');
    expect(roleLabel('apcaster')).toBe('魔法术士');
    expect(roleLabel(' apcarry ')).toBe('魔法射手');
    // 未知 / 空 / 非字符串 → 其他
    expect(roleLabel('unknown')).toBe('其他');
    expect(roleLabel('')).toBe('其他');
    expect(roleLabel('   ')).toBe('其他');
    expect(roleLabel(null)).toBe('其他');
    expect(roleLabel(undefined)).toBe('其他');
    expect(roleLabel({})).toBe('其他');
    expect(roleLabel(123)).toBe('其他');
  });

  it('roleText 展示文案：中文映射、未知原样返回、空为空串', () => {
    expect(roleText('APCaster')).toBe('魔法术士');
    expect(roleText('apcarry')).toBe('魔法射手');
    expect(roleText(' carry ')).toBe('核心输出');
    expect(roleText('  Mage  ')).toBe('Mage');
    expect(roleText('')).toBe('');
    expect(roleText('   ')).toBe('');
    expect(roleText(null)).toBe('');
    expect(roleText(undefined)).toBe('');
    expect(roleText({})).toBe('');
  });
});

describe('format 日期时间', () => {
  it('formatDateTime 本地时间格式与非法值', () => {
    const d = new Date(2026, 11, 17, 8, 5, 9);
    expect(formatDateTime(d)).toBe('2026-12-17 08:05');
    expect(formatDateTime(d, true)).toBe('12-17 08:05');
    expect(formatDateTime('2026-12-17T08:05:00')).toBe('2026-12-17 08:05');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('not-a-date')).toBe('—');
    expect(formatDateTime(new Date('invalid'))).toBe('—');
  });

  it('timeAgo 相对时间与未来/过期回退', () => {
    const base = new Date(2026, 11, 17, 8, 0, 0);
    const now = base.getTime();
    expect(timeAgo(base, now + 30_000)).toBe('刚刚');
    expect(timeAgo(base, now + 5 * 60_000)).toBe('5 分钟前');
    expect(timeAgo(base, now + 59 * 60_000)).toBe('59 分钟前');
    expect(timeAgo(base, now + 60 * 60_000)).toBe('1 小时前');
    expect(timeAgo(base, now + 23 * 3600_000)).toBe('23 小时前');
    expect(timeAgo(base, now + 24 * 3600_000)).toBe('1 天前');
    expect(timeAgo(base, now + 6 * 24 * 3600_000)).toBe('6 天前');
    expect(timeAgo(base, now + 7 * 24 * 3600_000)).toBe(formatDateTime(base, true));
    expect(timeAgo(base, now - 60_000)).toBe(formatDateTime(base, true));
    expect(timeAgo('', now)).toBe('');
    expect(timeAgo(null, now)).toBe('');
    expect(timeAgo(undefined, now)).toBe('');
    expect(timeAgo('bad', now)).toBe('');
  });
});
