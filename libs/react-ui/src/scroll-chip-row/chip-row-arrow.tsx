import { useCallback } from "react";
import type { MouseEvent, ReactNode } from "react";

import type { InlineEdge } from "#/scroll-chip-row/inline-edge.ts";

import { Chevron } from "./chevron.tsx";

/**
 * SVG path of the chevron drawn on each arrow, pointing back at the start or on toward the end.
 * @hime5 react-ui.chip-row-arrow.chevron-paths
 */
const PATHS = { start: "m15 6-6 6 6 6", end: "m9 6 6 6-6 6" } as const;

/**
 * Button at one end of the chip row that scrolls it a page in that direction; hidden from assistive
 * technology since chips stay reachable by keyboard.
 */
export const ChipRowArrow = ({
  side,
  onMove,
}: Readonly<{
  side: InlineEdge;
  onMove: (side: InlineEdge, origin: HTMLElement) => void;
}>): ReactNode => {
  const move = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      onMove(side, event.currentTarget);
    },
    [onMove, side],
  );
  return (
    <span data-side={side} data-slot="skerm-arrow">
      <button
        aria-hidden="true"
        data-slot="skerm-arrow-button"
        onClick={move}
        tabIndex={-1}
        type="button"
      >
        <Chevron path={PATHS[side]} />
      </button>
    </span>
  );
};
