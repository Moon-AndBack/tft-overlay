/**
 * 内联 SVG 图标（统一使用 currentColor，无外链资源）。
 * 几何路径逐字对齐旧版前端（品牌 / 置顶 / 收起 / 最小化 / 关闭 / 刷新）与 NAV_ICON_SVG 的既有定义。
 * 不传 size 时给出 16 默认尺寸；壳层 CSS 会按容器覆盖 svg 尺寸。
 */
import type { ReactElement } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
}

const BASE = {
  fill: 'none',
  'aria-hidden': true,
  focusable: 'false',
} as const;

function svgProps(size: number | undefined, className: string | undefined) {
  const s = typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : 16;
  return { width: s, height: s, className };
}

export function BrandMarkIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg">
      <path d="M2.3 11.4L1.6 4.6l3.5 2.6L8 2.3l2.9 4.9 3.5-2.6-.7 6.8H2.3z" fill="currentColor" />
      <rect x="2.3" y="12.4" width="11.4" height="1.5" rx=".7" fill="currentColor" />
    </svg>
  );
}

export function CompsIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="2.8" width="5.2" height="5.2" rx="1.3" />
      <rect x="10.3" y="2.8" width="5.2" height="5.2" rx="1.3" />
      <rect x="2.5" y="10.2" width="5.2" height="5.2" rx="1.3" />
      <rect x="10.3" y="10.2" width="5.2" height="5.2" rx="1.3" />
    </svg>
  );
}

export function ChampionsIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="6" r="2.7" />
      <path d="M3.8 14.6c.5-2.8 2.4-4.4 5.2-4.4s4.7 1.6 5.2 4.4" />
    </svg>
  );
}

export function AugmentsIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round">
      <path d="M9 2.2l1.5 4.3 4.3 1.5-4.3 1.5L9 13.8l-1.5-4.3L3.2 8l4.3-1.5L9 2.2z" />
      <path d="M13.8 11.8l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5.5-1.4z" strokeWidth={1.2} />
    </svg>
  );
}

export function ItemsIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 2.2l5 1.8v4.1c0 3.2-2 5.6-5 6.9-3-1.3-5-3.7-5-6.9V4L9 2.2z" />
      <path d="M9 5.3v5.4M6.4 7.7h5.2" />
    </svg>
  );
}

export function RecommendIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 2.4h4M8 2.4v4.1L4.4 13.2a1.4 1.4 0 0 0 1.2 2.1h6.8a1.4 1.4 0 0 0 1.2-2.1L10 6.5V2.4" />
      <path d="M6 11.2h6" />
    </svg>
  );
}

export function FavoritesIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round">
      <path d="M9 2.3l2 4.1 4.5.65-3.25 3.17.77 4.48L9 12.6l-4.02 2.1.77-4.48L2.5 7.05 7 6.4l2-4.1z" />
    </svg>
  );
}

export function SimulatorIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 18 18" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.8" y="2.8" width="12.4" height="12.4" rx="1.6" />
      <path d="M9 2.8v12.4M2.8 9h12.4" />
      <circle cx="6" cy="6" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PinIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.4 2.6l4 4-1.8.6-2.3 2.3-.4 2.1-1.4.4-3.9-3.9.4-1.4 2.1-.4 2.3-2.3 1-.4z" />
      <path d="M5.4 10.6L2.8 13.2" />
    </svg>
  );
}

export function CollapseIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10l4-4 4 4" />
    </svg>
  );
}

export function MinimizeIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
      <path d="M3 8h10" />
    </svg>
  );
}

export function CloseIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function RefreshIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.2 8a5.2 5.2 0 1 1-1.55-3.7" />
      <path d="M13.2 2.8v2.8h-2.8" />
    </svg>
  );
}

export function SearchIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2l3 3" />
    </svg>
  );
}

/**
 * 设置齿轮：6 齿对称齿轮 + 同心圆孔，中心精确在 (8, 8)。
 * 齿廓由极坐标生成（齿顶 r=6、齿根 r=4.75、孔 r=2），左右/上下坐标严格镜像，
 * 描边 1.5 与同组标题栏图标一致；避免手工路径的齿宽不匀与描边重叠。
 */
export function SettingsIcon({ size, className }: IconProps = {}): ReactElement {
  return (
    <svg {...BASE} {...svgProps(size, className)} viewBox="0 0 16 16" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.6 5.85L12.66 4.22L11.12 4.42L9.55 3.51L8.94 2.07L7.06 2.07L6.45 3.51L4.88 4.42L3.34 4.22L2.4 5.85L3.34 7.09L3.34 8.91L2.4 10.15L3.34 11.78L4.88 11.58L6.45 12.49L7.06 13.93L8.94 13.93L9.55 12.49L11.12 11.58L12.66 11.78L13.6 10.15L12.66 8.91L12.66 7.09Z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  );
}
