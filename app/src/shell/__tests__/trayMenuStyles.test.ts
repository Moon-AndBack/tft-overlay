import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const readCss = (relativePath: string): string =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const trayCss = readCss('../../styles/tray-menu.css');
const tokensCss = readCss('../../styles/tokens.css');

/** 取某个选择器规则体（第一次匹配；逗号分隔的多个选择器允许任意空白/换行）。 */
function ruleBody(css: string, selector: string): string {
  const pattern = selector
    .split(',')
    .map((part) => part.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
    .join('\\s*,\\s*');
  const match = new RegExp(`${pattern}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`未找到 CSS 规则: ${selector}`);
  return match[1];
}

/** 取规则体中的某个声明值（压缩多余空白）。 */
function decl(body: string, prop: string): string {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+);`).exec(body);
  if (!match) throw new Error(`未找到声明: ${prop}`);
  return match[1].trim().replace(/\s+/g, ' ');
}

/** 规则体中是否存在非 inset 外投影（透明圆角小窗无外阴影，外投影会被窗口边界裁切）。 */
function hasOuterShadow(body: string): boolean {
  const match = /box-shadow\s*:\s*([^;]+);/.exec(body);
  if (!match) return false;
  const layers = match[1].replace(/rgba?\([^)]*\)/g, 'c').split(',');
  return layers.some((layer) => !layer.trim().startsWith('inset '));
}

describe('托盘右键自绘菜单窗口样式（玻璃质感）', () => {
  it('菜单窗口根页面透明：html/body/#root 不铺不透明底色', () => {
    const root = ruleBody(
      trayCss,
      'html.is-tray-menu, html.is-tray-menu body, html.is-tray-menu #root',
    );
    expect(decl(root, 'background')).toBe('transparent');
    expect(decl(root, 'overflow')).toBe('hidden');
  });

  it('圆角保持 --app-radius（8px），较不透明玻璃渐变底保证菜单项可读性', () => {
    expect(tokensCss).toMatch(/--app-radius:\s*8px;/);
    const body = ruleBody(trayCss, '.tray-menu');
    expect(decl(body, 'border-radius')).toBe('var(--app-radius)');

    const background = decl(body, 'background');
    expect(background).toContain(
      'linear-gradient(180deg, rgba(255, 255, 255, 0.10), rgba(255, 255, 255, 0.02) 45%, transparent 60%)',
    );
    expect(background).toContain(
      'linear-gradient(180deg, rgba(44, 44, 49, 0.90), rgba(27, 27, 31, 0.92))',
    );
  });

  it('用 inset 高光/内描边替代外 box-shadow（外投影会在 140×88 窗口边界被裁掉）', () => {
    const body = ruleBody(trayCss, '.tray-menu');
    const shadow = decl(body, 'box-shadow');
    expect(shadow).toContain('inset 0 1px 0 rgba(255, 255, 255, 0.22)');
    expect(shadow).toContain('inset 0 0 0 1px rgba(255, 255, 255, 0.11)');
    expect(hasOuterShadow(body)).toBe(false);
    expect(trayCss).not.toContain('var(--shadow-pop)');
    expect(trayCss).not.toMatch(/backdrop-filter\s*:/);
  });
});
