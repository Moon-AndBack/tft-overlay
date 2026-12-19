/**
 * 纯格式化工具（从旧版 util 迁移，行为与边界保持一致）。
 * 仅依赖标准 JS，不访问 DOM / 网络 / Tauri。
 */

const ROLE_LABELS: Record<string, string> = {
  // 旧版单位 role（阵容单位 carry/tank/cap/other），保持既有中文语义
  carry: '核心输出',
  tank: '前排坦克',
  cap: '功能位',
  other: '其他',
  // 英雄职业 role（缓存实际取值 + 常见通用值），大小写不敏感
  apcarry: '魔法射手',
  apcaster: '魔法术士',
  adcarry: '物理射手',
  adcaster: '物理术士',
  aptank: '魔法坦克',
  adtank: '物理坦克',
  apfighter: '魔法战士',
  adfighter: '物理战士',
  apreaper: '魔法刺客',
  adreaper: '物理刺客',
  apspecialist: '魔法专精',
  adspecialist: '物理专精',
  hspecialist: '混合专精',
  support: '辅助',
  apsupport: '魔法辅助',
  adsupport: '物理辅助',
};

/** 数组容错：非数组返回空数组。 */
export function asArray<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** 文本容错：字符串原样返回；有限数字转字符串；其余返回 ''。 */
export function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** 数值容错：数字须有限；非空数字字符串解析为有限数；否则返回 fallback（默认 0）。 */
export function asNumber(value: unknown, fallback?: number): number {
  const fb = typeof fallback === 'number' ? fallback : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fb;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fb;
}

/** 数值夹取；非有限数返回 min。 */
export function clamp(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** 固定小数位；缺失/非法返回 '—'。 */
export function fixed(value: unknown, digits?: number): string {
  const d = typeof digits === 'number' ? digits : 2;
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(d);
}

/** 0..1 小数 → 百分比字符串，如 0.1099 → '10.99%'；缺失/非法返回 '—'。 */
export function pct(value: unknown, digits?: number): string {
  const d = typeof digits === 'number' ? digits : 2;
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  return (n * 100).toFixed(d) + '%';
}

/** 整千分位格式化（zh-CN，先四舍五入取整）；缺失/非法返回 '—'。 */
export function int(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('zh-CN');
}

/** 紧凑计数（万/亿），用于小空间展示；缺失/非法返回 '—'。 */
export function compactNum(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (abs >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return int(n);
}

/** 星级文本：1..3 颗 ★（向下取整并夹取，非法按 1 星）。 */
export function starText(star: unknown): string {
  let n = Math.floor(asNumber(star, 1));
  if (!Number.isFinite(n) || n < 1) n = 1;
  if (n > 3) n = 3;
  return '★'.repeat(n);
}

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') return new Date(value);
  return new Date(String(value));
}

/**
 * ISO 时间 → 本地时间字符串。
 * compact=false: 'YYYY-MM-DD HH:mm'；compact=true: 'MM-DD HH:mm'；非法/空值返回 '—'。
 */
export function formatDateTime(iso: unknown, compact?: boolean): string {
  if (!iso) return '—';
  const d = toDate(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number): string => String(n).padStart(2, '0');
  const y = d.getFullYear();
  const mo = pad(d.getMonth() + 1);
  const da = pad(d.getDate());
  const h = pad(d.getHours());
  const mi = pad(d.getMinutes());
  return compact ? `${mo}-${da} ${h}:${mi}` : `${y}-${mo}-${da} ${h}:${mi}`;
}

/** 相对时间描述（用于轻量提示）；now 可注入以便测试。 */
export function timeAgo(iso: unknown, now: number = Date.now()): string {
  if (!iso) return '';
  const d = toDate(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = now - d.getTime();
  if (diff < 0) return formatDateTime(d, true);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} 天前`;
  return formatDateTime(d, true);
}

function roleKeyOf(role: unknown): string {
  return (role === null || role === undefined ? '' : String(role)).trim().toLowerCase();
}

/** 源 role → 中文标签（已知值大小写/空白不敏感映射；未知/空按“其他”）。 */
export function roleLabel(role: unknown): string {
  return ROLE_LABELS[roleKeyOf(role)] || '其他';
}

/** 展示用 role 文案：已知值 → 中文标签（大小写不敏感）；未知非空原样返回；空 → ''。 */
export function roleText(role: unknown): string {
  const raw = asText(role).trim();
  if (!raw) return '';
  return ROLE_LABELS[raw.toLowerCase()] || raw;
}
