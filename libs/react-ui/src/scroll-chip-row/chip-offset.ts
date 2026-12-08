/** @hime5 react-ui.chip-offset.floor */
const FLOOR = 0;

/** @hime5 react-ui.chip-offset.half */
const HALF = 2;

/** @hime5 react-ui.chip-offset.page-ratio */
const PAGE_RATIO = 0.8;

/** @hime5 react-ui.chip-offset.placement */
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
