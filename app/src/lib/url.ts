/**
 * URL 校验与图片占位纯逻辑（从旧版 util 的 safeUrl / isHttpUrl / img 占位规则迁移）。
 */

/** 只允许 http/https 绝对地址：合法返回 trim 后的地址，否则返回 ''。 */
export function safeUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

/** 是否为可用的 http/https 绝对地址（供 SafeImg 使用）。 */
export function isHttpUrl(url: unknown): boolean {
  return safeUrl(url) !== '';
}

/** 图片占位字符：优先显式 glyph，否则名称首字符，否则 '?'（只取第 1 个字符）。 */
export function imgFallbackGlyph(name: unknown, glyph?: string): string {
  const nameText = name === null || name === undefined ? '' : String(name);
  const explicit = typeof glyph === 'string' ? glyph : '';
  return (explicit || nameText.trim().charAt(0) || '?').charAt(0);
}
