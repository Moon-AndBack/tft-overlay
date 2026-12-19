import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const readCss = (relativePath: string): string =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const shellCss = readCss('../../styles/shell.css');
const tokensCss = readCss('../../styles/tokens.css');
const baseCss = readCss('../../styles/base.css');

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

describe('贴顶指示条窗口样式（独立 peek 窗口）', () => {
  it('高度 token 为 15px，.peek-window 高度 100% 占满整宽（消除取整缝隙）', () => {
    expect(tokensCss).toMatch(/--peek-h:\s*15px;/);
    const body = ruleBody(shellCss, '.peek-window');
    expect(decl(body, 'height')).toBe('100%');
    expect(decl(body, 'width')).toBe('100%');
  });

  it('指示条窗口根页面透明：html/body/#root 不铺不透明底色', () => {
    const root = ruleBody(
      shellCss,
      'html.is-peek-window, html.is-peek-window body, html.is-peek-window #root',
    );
    expect(decl(root, 'background')).toBe('transparent');
    expect(decl(root, 'overflow')).toBe('hidden');
    expect(baseCss).toMatch(/html,\s*body\s*\{[^}]*background:\s*transparent;/);
  });

  it('指示条底色与主窗口底色同源（#202020），不透明度 22% 对齐程序亚克力 tint，hover 略高', () => {
    const rgb = (name: string): string => {
      const match = new RegExp(`${name}:\\s*rgba\\((\\d+), (\\d+), (\\d+)`).exec(tokensCss);
      if (!match) throw new Error(`未找到 token: ${name}`);
      return match.slice(1, 4).join(', ');
    };
    expect(rgb('--peek-bg')).toBe(rgb('--glass-strong'));
    expect(rgb('--peek-bg-hover')).toBe('44, 44, 44');
    expect(tokensCss).toMatch(/--peek-bg:\s*rgba\(32, 32, 32, 0\.22\);/);
    expect(tokensCss).toMatch(/--peek-bg-hover:\s*rgba\(44, 44, 44, 0\.30\);/);
  });

  it('15px 简化质感：单层深色底 + 仅顶部 1px 柔和高光，无全周描边/双渐变，吸顶顶部直角、底部 --app-radius 圆角', () => {
    const body = ruleBody(shellCss, '.peek-window');
    const background = decl(body, 'background');
    expect(background).toBe('var(--peek-bg)');
    expect(background).not.toContain('gradient');
    expect(decl(body, 'border-radius')).toBe('0 0 var(--app-radius) var(--app-radius)');

    const shadow = decl(body, 'box-shadow');
    expect(shadow).toBe('inset 0 1px 0 rgba(255, 255, 255, 0.14)');
    expect(shadow).not.toContain('inset 0 0 0 1px');
    expect(hasOuterShadow(body)).toBe(false);
    expect(body).not.toMatch(/backdrop-filter\s*:/);
    expect(body).not.toMatch(/border(?:-(?:top|right|bottom|left))?\s*:/);
    expect(shellCss).not.toMatch(/\.peek-window[^{]*::(?:before|after)/);
  });

  it('15px 适配：padding 0 7px + overflow hidden，hover/focus 轻微提亮底色与箭头', () => {
    const body = ruleBody(shellCss, '.peek-window');
    expect(decl(body, 'padding')).toBe('0 7px');
    expect(decl(body, 'overflow')).toBe('hidden');

    const hover = ruleBody(shellCss, '.peek-window:hover, .peek-window:focus-visible');
    expect(decl(hover, 'background')).toBe('var(--peek-bg-hover)');
    expect(decl(hover, 'box-shadow')).toBe('inset 0 1px 0 rgba(255, 255, 255, 0.22)');
    expect(hasOuterShadow(hover)).toBe(false);
    expect(decl(ruleBody(shellCss, '.peek-window:hover [data-peek-chevron]'), 'color')).toBe(
      'var(--text)',
    );
  });

  it('下箭头绝对定位在水平中点并垂直居中，尺寸 12×12 适配 15px 条高', () => {
    expect(decl(ruleBody(shellCss, '.peek-window'), 'position')).toBe('relative');

    const chevron = ruleBody(shellCss, '.peek-window [data-peek-chevron]');
    expect(decl(chevron, 'position')).toBe('absolute');
    expect(decl(chevron, 'left')).toBe('50%');
    expect(decl(chevron, 'top')).toBe('50%');
    expect(decl(chevron, 'width')).toBe('12px');
    expect(decl(chevron, 'height')).toBe('12px');
    expect(decl(chevron, 'transform')).toBe('translate(-50%, -50%)');
  });

  it('品牌文字使用既有文字 token，11px 整数字号 + 行高 1，且窄宽下仍保留显示', () => {
    const title = ruleBody(shellCss, '.peek-window .titlebar-title');
    expect(decl(title, 'display')).toBe('inline');
    expect(decl(title, 'font-size')).toBe('11px');
    expect(decl(title, 'line-height')).toBe('1');
    expect(decl(title, 'color')).toBe('var(--text)');
  });

  it('贴顶指示条挂载从顶部滑入（~120ms），展开时上滑淡出（~90ms）', () => {
    // 入场动画不保留 fill-mode：隐藏窗口首次 show 时动画时间轴可能不推进，
    // 带 both/backwards 会停在 opacity:0 首帧；无填充则直接呈现最终可见态。
    const body = ruleBody(shellCss, '.peek-window');
    expect(decl(body, 'animation')).toBe('peek-slide-in 120ms var(--ease)');
    expect(decl(body, 'animation')).not.toMatch(/\b(?:both|backwards|forwards)\b/);

    const leaving = ruleBody(shellCss, '.peek-window.is-leaving');
    expect(decl(leaving, 'animation')).toBe('peek-slide-out 90ms var(--ease) forwards');
    expect(decl(leaving, 'pointer-events')).toBe('none');

    expect(shellCss).toMatch(
      /@keyframes peek-slide-in\s*\{\s*from\s*\{\s*opacity:\s*0;\s*transform:\s*translateY\(-100%\);\s*\}\s*to\s*\{\s*opacity:\s*1;\s*transform:\s*translateY\(0\);\s*\}\s*\}/,
    );
    expect(shellCss).toMatch(
      /@keyframes peek-slide-out\s*\{\s*from\s*\{\s*opacity:\s*1;\s*transform:\s*translateY\(0\);\s*\}\s*to\s*\{\s*opacity:\s*0;\s*transform:\s*translateY\(-100%\);\s*\}\s*\}/,
    );
    expect(shellCss).not.toContain('peek-window-in');
    // prefers-reduced-motion 沿用 responsive.css 的全局降级规则
    expect(readCss('../../styles/responsive.css')).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration:\s*0\.01ms !important/,
    );
  });

  it('旧主窗口内 20px 指示条规则已清理', () => {
    expect(shellCss).not.toContain('.peek-bar');
    expect(shellCss).not.toContain('body.is-peek');
    expect(shellCss).not.toContain('.peek-expand-btn');
  });

  it('.app 圆角取 --app-radius: 8px，壳层（.app / .titlebar）不绘制背景阴影，.peek-window 仅 inset 高光', () => {
    expect(decl(ruleBody(shellCss, '.app'), 'border-radius')).toBe('var(--app-radius)');
    expect(tokensCss).toMatch(/--app-radius:\s*8px;/);
    expect(ruleBody(shellCss, '.app')).not.toMatch(/box-shadow\s*:/);
    expect(ruleBody(shellCss, '.titlebar')).not.toMatch(/box-shadow\s*:/);
    const peekBody = ruleBody(shellCss, '.peek-window');
    expect(peekBody).toMatch(/box-shadow\s*:/);
    expect(hasOuterShadow(peekBody)).toBe(false);
  });

  it('标题栏的折叠态与无筛选条规则同样不带投影', () => {
    expect(ruleBody(shellCss, 'body.is-collapsed .titlebar')).not.toMatch(/box-shadow\s*:/);
    expect(
      ruleBody(
        shellCss,
        '.app:not(:has(.comps-toolbar, .champs-toolbar, .items-toolbar, .aug-toolbar, .rec-top)) .titlebar',
      ),
    ).not.toMatch(/box-shadow\s*:/);
  });
});
