import { describe, expect, it } from 'vitest';
import { imgFallbackGlyph, isHttpUrl, safeUrl } from './url';

describe('url 校验', () => {
  it('safeUrl 只接受 http/https 绝对地址并 trim', () => {
    expect(safeUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(safeUrl('  http://example.com/x  ')).toBe('http://example.com/x');
    expect(safeUrl('HTTPS://CDN.OP.GG/x.png')).toBe('HTTPS://CDN.OP.GG/x.png');
    expect(safeUrl('ftp://example.com/a.png')).toBe('');
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('data:image/png;base64,xxx')).toBe('');
    expect(safeUrl('/relative/path.png')).toBe('');
    expect(safeUrl('//example.com/a.png')).toBe('');
    expect(safeUrl('')).toBe('');
    expect(safeUrl('   ')).toBe('');
    expect(safeUrl(null)).toBe('');
    expect(safeUrl(undefined)).toBe('');
    expect(safeUrl(123)).toBe('');
    expect(safeUrl({ toString: () => 'https://example.com' })).toBe('');
  });

  it('isHttpUrl 与 safeUrl 一致', () => {
    expect(isHttpUrl('https://op.gg/a.png')).toBe(true);
    expect(isHttpUrl('http://op.gg')).toBe(true);
    expect(isHttpUrl(' http://op.gg ')).toBe(true);
    expect(isHttpUrl('https://')).toBe(true);
    expect(isHttpUrl('')).toBe(false);
    expect(isHttpUrl('ftp://op.gg')).toBe(false);
    expect(isHttpUrl('javascript:void(0)')).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
    expect(isHttpUrl(42)).toBe(false);
  });
});

describe('imgFallbackGlyph', () => {
  it('优先显式 glyph，否则名称首字符，否则 ?', () => {
    expect(imgFallbackGlyph('盖伦')).toBe('盖');
    expect(imgFallbackGlyph('  ahri')).toBe('a');
    expect(imgFallbackGlyph('阿狸', '狐')).toBe('狐');
    expect(imgFallbackGlyph('阿狸', '')).toBe('阿');
    expect(imgFallbackGlyph('阿狸', 'AB')).toBe('A');
    expect(imgFallbackGlyph('')).toBe('?');
    expect(imgFallbackGlyph('   ')).toBe('?');
    expect(imgFallbackGlyph(null)).toBe('?');
    expect(imgFallbackGlyph(undefined)).toBe('?');
    expect(imgFallbackGlyph(123)).toBe('1');
  });
});
