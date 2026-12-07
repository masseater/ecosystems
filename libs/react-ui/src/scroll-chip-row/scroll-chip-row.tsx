import { Array as Arr, Option, String as Str, pipe } from "effect";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { pageDistance, revealOffset } from "#/scroll-chip-row/chip-offset.ts";
import { INLINE_EDGE } from "#/scroll-chip-row/inline-edge.ts";
import type { InlineEdge } from "#/scroll-chip-row/inline-edge.ts";

import { ChipRowArrow } from "./chip-row-arrow.tsx";

/**
 * Selector for the selected chip, marked by aria-current or a pressed toggle.
 * @hime5 react-ui.scroll-chip-row.current-selector
 */
const CURRENT = '[aria-current]:not([aria-current="false"]), [aria-pressed="true"]';

/**
 * Mutation observer options that watch for chips being added or changing their selected state.
 * @hime5 react-ui.scroll-chip-row.observed
 */
const OBSERVED = {
  subtree: true,
  childList: true,
  attributeFilter: ["aria-current", "aria-pressed"],
};

/**
 * Selector for the row wrapper an arrow button belongs to.
 * @hime5 react-ui.scroll-chip-row.row-selector
 */
const ROW = '[data-slot="skerm-row"]';

/**
 * Selector for the scrolling list inside a row.
 * @hime5 react-ui.scroll-chip-row.scroller-selector
 */
const SCROLLER = '[data-slot="skerm-scroller"]';

/**
 * Unit suffix stripped from the computed scroll padding to read it as a number.
 * @hime5 react-ui.scroll-chip-row.pixels
 */
const PIXELS = "px";

/**
 * Sign of a scroll toward the inline start.
 * @hime5 react-ui.scroll-chip-row.backward
 */
const BACKWARD = -1;

/**
 * Sign of a scroll toward the inline end.
 * @hime5 react-ui.scroll-chip-row.forward
 */
const FORWARD = 1;

/**
 * Scroll sign for each arrow side.
 * @hime5 react-ui.scroll-chip-row.directions
 */
const DIRECTIONS = { start: BACKWARD, end: FORWARD } as const;

/** Reads the scroll padding of the list, which is the width of its faded edge. */
const marginOf = (scroller: HTMLElement): number =>
  pipe(getComputedStyle(scroller).scrollPaddingInlineStart, Str.replace(PIXELS, ""), Number);

/** Scrolls the list so a chip is out of the faded edge, centering it when needed. */
const revealChip = (scroller: HTMLElement, chip: HTMLElement): void => {
  scroller.scrollTo({
    left: revealOffset({
      chipStart: chip.offsetLeft,
      chipWidth: chip.offsetWidth,
      viewWidth: scroller.clientWidth,
      scrollLeft: scroller.scrollLeft,
      margin: marginOf(scroller),
    }),
  });
};

/**
 * Finds the chip that became selected in a mutation, or the currently selected chip when the
 * mutation did not select one.
 */
const activatedBy = (scroller: HTMLElement, record: MutationRecord): Element | null => {
  if (
    record.type === "attributes" &&
    record.target instanceof Element &&
    record.target.matches(CURRENT)
  ) {
    return record.target;
  }
  return scroller.querySelector(CURRENT);
};

/** Scrolls to the selected chip when one exists. */
const revealCurrent = (scroller: HTMLElement, chip: Element | null): void => {
  if (chip instanceof HTMLElement) {
    revealChip(scroller, chip);
  }
};

/**
 * Horizontally scrolling navigation row of filter chips with arrow buttons that keeps the selected
 * chip in view.
 */
export const ScrollChipRow = ({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>): ReactNode => {
  const attach = useCallback((scroller: HTMLUListElement) => {
    const observer = new MutationObserver((records) => {
      pipe(
        records,
        Arr.map((record) => {
          revealCurrent(scroller, activatedBy(scroller, record));
          return record;
        }),
      );
    });
    revealCurrent(scroller, scroller.querySelector(CURRENT));
    observer.observe(scroller, OBSERVED);
    return (): void => {
      observer.disconnect();
    };
  }, []);
  const move = useCallback((side: InlineEdge, origin: HTMLElement) => {
    pipe(
      Option.fromNullishOr(origin.closest(ROW)),
      Option.flatMapNullishOr((row) => row.querySelector<HTMLElement>(SCROLLER)),
      Option.map((scroller) => {
        scroller.scrollBy({ left: DIRECTIONS[side] * pageDistance(scroller.clientWidth) });
        return scroller;
      }),
    );
  }, []);
  return (
    <nav aria-label={label} data-slot="skerm-row">
      <ul data-slot="skerm-scroller" ref={attach} role="list">
        {children}
      </ul>
      <ChipRowArrow onMove={move} side={INLINE_EDGE.start} />
      <ChipRowArrow onMove={move} side={INLINE_EDGE.end} />
    </nav>
  );
};
