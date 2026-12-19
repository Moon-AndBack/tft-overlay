import { useState } from 'react';
import { isHttpUrl } from '../../lib/url';

export interface SafeImgProps {
  src?: string | null;
  alt: string;
  className?: string;
  /** 占位字符（缺省取 alt 首字符，再缺省 '?'） */
  glyph?: string;
  title?: string;
}

/** 统一安全图片：仅允许 http/https（isHttpUrl）；非法地址或加载失败时降级为 .img-fallback 占位。 */
export function SafeImg({ src, alt, className, glyph, title }: SafeImgProps) {
  const altText = typeof alt === 'string' ? alt : '';
  const safe = typeof src === 'string' && isHttpUrl(src) ? src.trim() : '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = safe !== '' && failedSrc === safe;

  if (!safe || failed) {
    const fallbackGlyph = (glyph || altText.trim().charAt(0) || '?').charAt(0);
    return (
      <span
        className={['img-fallback', 'img', className].filter(Boolean).join(' ')}
        role="img"
        aria-label={altText}
        title={title || altText}
      >
        {fallbackGlyph}
      </span>
    );
  }

  return (
    <img
      className={['img', className].filter(Boolean).join(' ')}
      src={safe}
      alt={altText}
      loading="lazy"
      decoding="async"
      title={title || undefined}
      onError={() => {
        setFailedSrc(safe);
      }}
    />
  );
}
