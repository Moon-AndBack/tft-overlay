import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';

export type PageScrollProps = HTMLAttributes<HTMLDivElement>;

/** 页面唯一滚动区（.page-scroll）；支持 ref 转发（滚动到顶部）与透传其余 div 属性。 */
export const PageScroll = forwardRef<HTMLDivElement, PageScrollProps>(function PageScroll(
  { className, ...rest },
  ref,
) {
  const classes = className ? `page-scroll ${className}` : 'page-scroll';
  return <div ref={ref} className={classes} {...rest} />;
});
