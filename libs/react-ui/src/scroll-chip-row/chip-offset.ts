/**
 * Smallest scroll position, so centering a chip near the row's start never scrolls before it.
 * @hime5 react-ui.chip-offset.floor
 */
const FLOOR = 0;

/**
 * Divisor that splits the leftover row width evenly on both sides of a centered chip.
 * @hime5 react-ui.chip-offset.half
 */
const HALF = 2;

/**
 * Share of the visible row width an arrow press scrolls, leaving some chips in view for context.
 * @hime5 react-ui.chip-offset.page-ratio
 */
const PAGE_RATIO = 0.8;

/**
 * Geometry of one chip inside the scrolling row, with the current scroll position and the margin a
 * chip must keep from the edges.
 */
export type Placement = Readonly<{
  chipStart: number;
  chipWidth: number;
  viewWidth: number;
  scrollLeft: number;
  margin: number;
}>;

/**
 * Scroll position that puts the chip in the middle of the visible row, clamped at the row's start.
 */
const centeredOffset = ({ chipStart, chipWidth, viewWidth }: Placement): number =>
  Math.max(FLOOR, chipStart - (viewWidth - chipWidth) / HALF);

/**
 * Tells whether the chip already sits fully inside the visible row with the margin kept on both
 * sides.
 */
const isClear = ({ chipStart, chipWidth, viewWidth, scrollLeft, margin }: Placement): boolean =>
  chipStart >= scrollLeft + margin && chipStart + chipWidth <= scrollLeft + viewWidth - margin;

/**
 * Scroll position that brings the current chip into view, keeping the row still when the chip is
 * already visible.
 */
export const revealOffset = (placement: Placement): number => {
  if (isClear(placement)) {
    return placement.scrollLeft;
  }
  return centeredOffset(placement);
};

/** How far one press of an arrow button scrolls the chip row. */
export const pageDistance = (viewWidth: number): number => viewWidth * PAGE_RATIO;
