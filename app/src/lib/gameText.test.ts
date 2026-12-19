import { describe, expect, it } from 'vitest';
import { GAME_ICON_LABELS, sanitizeGameText } from './gameText';

const EXPECTED_LABELS: Record<string, string> = {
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

describe('GAME_ICON_LABELS', () => {
  it('导出 15 项映射（旧 10 项 + v1.3 羁绊文案 5 项）', () => {
    expect(GAME_ICON_LABELS).toEqual(EXPECTED_LABELS);
    expect(Object.keys(GAME_ICON_LABELS)).toHaveLength(15);
    for (const [key, label] of Object.entries(EXPECTED_LABELS)) {
      expect(Object.prototype.hasOwnProperty.call(GAME_ICON_LABELS, key)).toBe(true);
      expect(GAME_ICON_LABELS[key]).toBe(label);
    }
  });
});

describe('sanitizeGameText', () => {
  it('全部已知占位符按旧表替换为中文括注', () => {
    expect(sanitizeGameText('%i:scaleAP%')).toBe('（法强加成）');
    expect(sanitizeGameText('%i:scaleAD%')).toBe('（攻击力加成）');
    expect(sanitizeGameText('%i:scaleHealth%')).toBe('（生命值加成）');
    expect(sanitizeGameText('%i:scaleArmor%')).toBe('（护甲加成）');
    expect(sanitizeGameText('%i:scaleMR%')).toBe('（魔抗加成）');
    expect(sanitizeGameText('%i:scaleAS%')).toBe('（攻速加成）');
    expect(sanitizeGameText('%i:scaleMana%')).toBe('（法力值加成）');
    expect(sanitizeGameText('%i:star%')).toBe('（星级）');
    expect(sanitizeGameText('%i:gold%')).toBe('（金币）');
    expect(sanitizeGameText('%i:scaleCrit%')).toBe('（暴击加成）');
  });

  it('v1.3 新增羁绊文案占位符：伤害减免/伤害增幅/法术吸血/暴击伤害/法力回复', () => {
    expect(sanitizeGameText('%i:scaleDR%')).toBe('（伤害减免）');
    expect(sanitizeGameText('%i:scaleDA%')).toBe('（伤害增幅）');
    expect(sanitizeGameText('%i:scaleSV%')).toBe('（法术吸血）');
    expect(sanitizeGameText('%i:scaleCritMult%')).toBe('（暴击伤害）');
    expect(sanitizeGameText('%i:scaleManaRegen%')).toBe('（法力回复）');
    expect(sanitizeGameText('(2)150护盾值；6% %i:scaleDA%')).toBe('(2)150护盾值；6% （伤害增幅）');
    expect(sanitizeGameText('%i:SCALEDR%%i:ScaleSv%')).toBe('（伤害减免）（法术吸血）');
  });

  it('name 大小写不敏感且忽略首尾空白', () => {
    expect(sanitizeGameText('%i:SCALEAP%')).toBe('（法强加成）');
    expect(sanitizeGameText('%i:Star%')).toBe('（星级）');
    expect(sanitizeGameText('%i:ScaleHealth%')).toBe('（生命值加成）');
    expect(sanitizeGameText('%i: scaleAD %')).toBe('（攻击力加成）');
    expect(sanitizeGameText('%i:\tgold\n%')).toBe('（金币）');
  });

  it('混排文本中的多个占位符全部替换，其余文字保留', () => {
    expect(sanitizeGameText('获得 %i:gold% 金币，并获得 %i:scaleAP% 和 %i:scaleCrit%')).toBe(
      '获得 （金币） 金币，并获得 （法强加成） 和 （暴击加成）',
    );
    expect(sanitizeGameText('%i:star%%i:gold%')).toBe('（星级）（金币）');
  });

  it('未知占位符去掉，空 name 也去掉', () => {
    expect(sanitizeGameText('%i:unknown%')).toBe('');
    expect(sanitizeGameText('前%i:foo%后')).toBe('前后');
    expect(sanitizeGameText('%i:%')).toBe('');
    expect(sanitizeGameText('%i:   %')).toBe('');
    expect(sanitizeGameText('a %i:scaleAP2% b %i:star% c')).toBe('a  b （星级） c');
  });

  it('原型链键不命中映射，按未知占位符去掉', () => {
    expect(sanitizeGameText('%i:__proto__%')).toBe('');
    expect(sanitizeGameText('%i:constructor%')).toBe('');
    expect(sanitizeGameText('%i:toString%')).toBe('');
    expect(sanitizeGameText('%i:hasOwnProperty%')).toBe('');
    expect(sanitizeGameText('%i:valueOf%')).toBe('');
  });

  it('非字符串返回空串', () => {
    expect(sanitizeGameText(null)).toBe('');
    expect(sanitizeGameText(undefined)).toBe('');
    expect(sanitizeGameText(123)).toBe('');
    expect(sanitizeGameText(true)).toBe('');
    expect(sanitizeGameText({})).toBe('');
    expect(sanitizeGameText([])).toBe('');
    expect(sanitizeGameText(() => '%i:star%')).toBe('');
  });

  it('不做 HTML 转义：<br>、标签、引号与 & 原样保留', () => {
    expect(sanitizeGameText('<b>%i:star%</b> & "引号" \'单引号\'')).toBe(
      '<b>（星级）</b> & "引号" \'单引号\'',
    );
    expect(sanitizeGameText('第一行<br>第二行')).toBe('第一行<br>第二行');
    expect(sanitizeGameText('<script>alert(1)</script>%i:gold%')).toBe('<script>alert(1)</script>（金币）');
  });

  it('?、@xxx@、<br>、换行与其它文本原样保留', () => {
    expect(sanitizeGameText('每回合? @TFTUnitProperty@<br>下一行\n%i:star%')).toBe(
      '每回合? @TFTUnitProperty@<br>下一行\n（星级）',
    );
    expect(sanitizeGameText('@xxx@ ?')).toBe('@xxx@ ?');
    expect(sanitizeGameText('line1\nline2\r\n%i:gold%')).toBe('line1\nline2\r\n（金币）');
  });

  it('无占位符与空串原样返回；未闭合/不完整占位符保留', () => {
    expect(sanitizeGameText('')).toBe('');
    expect(sanitizeGameText('纯文本，没有占位符。')).toBe('纯文本，没有占位符。');
    expect(sanitizeGameText('%i:star')).toBe('%i:star');
    expect(sanitizeGameText('100% 加成 %i:gold')).toBe('100% 加成 %i:gold');
    expect(sanitizeGameText('%i:star% 剩余 %i:gold')).toBe('（星级） 剩余 %i:gold');
  });
});
