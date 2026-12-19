import { Fragment, type ReactNode } from 'react';

export interface PageOverviewProps {
  parts: readonly ReactNode[];
  tags?: readonly ReactNode[];
  hidden?: boolean;
}

/** 页面概览条：.comps-overview > .overview-line（part 间以 · 分隔）+ .overview-badges。 */
export function PageOverview({ parts, tags, hidden = false }: PageOverviewProps) {
  const partList = Array.isArray(parts) ? parts : [];
  const tagList = Array.isArray(tags) ? tags : [];
  const isEmpty = partList.length === 0 && tagList.length === 0;

  return (
    <div className="comps-overview" hidden={hidden || isEmpty}>
      {partList.length ? (
        <div className="overview-line">
          {partList.map((part, index) => (
            <Fragment key={index}>
              {index > 0 ? <span className="dot-sep">·</span> : null}
              {part}
            </Fragment>
          ))}
        </div>
      ) : null}
      {tagList.length ? (
        <div className="overview-badges">
          {tagList.map((tag, index) => (
            <Fragment key={index}>{tag}</Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}
