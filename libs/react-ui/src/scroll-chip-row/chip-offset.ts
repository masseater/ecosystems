/** @hime5 react-ui.chip-offset.floor Smallest scroll position, so centering a chip near the row's start never scrolls before it. */
const FLOOR = 0;

/** @hime5 react-ui.chip-offset.half Divisor that splits the leftover row width evenly on both sides of a centered chip. */
const HALF = 2;

/** @hime5 react-ui.chip-offset.page-ratio Share of the visible row width an arrow press scrolls, leaving some chips in view for context. */
const PAGE_RATIO = 0.8;

export type Placement = Readonly<{
  chipStart: number;
  chipWidth: number;
  viewWidth: number;
  scrollLeft: number;
  margin: number;
}>;

const centeredOffset = ({ chipStart, chipWidth, viewWidth }: Placement): number =>
  Math.max(FLOOR, chipStart - (viewWidth - chipWidth) / HALF);

const isClear = ({ chipStart, chipWidth, viewWidth, scrollLeft, margin }: Placement): boolean =>
  chipStart >= scrollLeft + margin && chipStart + chipWidth <= scrollLeft + viewWidth - margin;

export const revealOffset = (placement: Placement): number => {
  if (isClear(placement)) {
    return placement.scrollLeft;
  }
  return centeredOffset(placement);
};

export const pageDistance = (viewWidth: number): number => viewWidth * PAGE_RATIO;
