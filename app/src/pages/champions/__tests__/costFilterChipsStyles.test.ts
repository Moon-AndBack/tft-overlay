import { describe, expect, it } from 'vitest';
// 项目 tsconfig 仅加载 vite/client（未安装 @types/node）；Vitest 的 Node 运行时直接提供 node:fs。
// @ts-ignore
import { readFileSync } from 'node:fs';

const readCss = (relativePath: string): string => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const avatarsCss = readCss('../../../styles/avatars.css');
const championsCss = readCss('../../../styles/pages/champions.css');
const overridesCss = readCss('../../../styles/pages/overrides.css');

function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`未找到 CSS 规则: ${selector}`);
  return match[1];
}

function decl(body: string, prop: string): string {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+);`).exec(body);
  if (!match) throw new Error(`未找到声明: ${prop}`);
  return match[1].trim().replace(/\s+/g, ' ');
}

function propNames(body: string): string[] {
  return body
    .split(';')
    .map((part) => part.split(':')[0]?.trim() ?? '')
    .filter(Boolean);
}

describe('费用筛选 chips 样式', () => {
  it('7 个 chip 共用 .cost-chip 基类，高度/内边距/字号/字重/描边/圆角完全一致', () => {
    const base = ruleBody(championsCss, '.cost-chip');
    expect(decl(base, 'height')).toBe('26px');
    expect(decl(base, 'min-height')).toBe('26px');
    expect(decl(base, 'padding')).toBe('4px 10px');
    expect(decl(base, 'font-size')).toBe('10px');
    expect(decl(base, 'font-weight')).toBe('700');
    expect(decl(base, 'line-height')).toBe('1');
    expect(decl(base, 'border')).toBe('1px solid rgba(255, 255, 255, 0.09)');
    expect(decl(base, 'border-radius')).toBe('var(--radius-pill)');

    // 费用类只改配色，不再覆盖任何尺寸/字重属性
    const tinted = ruleBody(overridesCss, '.cost-chip:is(.cost-1, .cost-2, .cost-3, .cost-4, .cost-5, .cost-7)');
    for (const prop of ['height', 'min-height', 'padding', 'font-size', 'font-weight', 'line-height', 'border', 'border-width', 'border-radius']) {
      expect(propNames(tinted)).not.toContain(prop);
    }
  });

  it('五费+ 使用与 .cost-7 相同棱彩变量（6 色 conic-gradient + 紫色微光，不混金色）', () => {
    const seven = ruleBody(avatarsCss, '.cost-7');
    const plus = ruleBody(overridesCss, '.cost-chip.cost-plus');
    for (const prop of ['--cost-color', '--cost-glow', '--cost-ring']) {
      expect(decl(plus, prop)).toBe(decl(seven, prop));
    }
    expect(decl(plus, '--cost-ring')).toBe('var(--cost-7)');
    expect(decl(plus, '--cost-glow')).toBe('rgba(177, 140, 255, 0.55)');
    expect(decl(plus, 'background')).toBe('var(--cost-ring)');
    expect(decl(plus, 'border-color')).toBe('var(--cost-color)');
    expect(plus).not.toMatch(/var\(--cost-5\)|#ffd866|linear-gradient/);
  });

  it('五费+ 选中态保留白描边 + accent 外环与深色可读文字', () => {
    const active = ruleBody(overridesCss, '.cost-chip.cost-plus.is-active');
    expect(decl(active, 'border-color')).toBe('#ffffff');
    expect(decl(active, 'background')).toBe('var(--cost-ring)');
    expect(decl(active, 'color')).toBe('#0b0d12');
    expect(decl(active, 'box-shadow')).toContain('rgba(96, 205, 255, 0.9)');
  });
});
