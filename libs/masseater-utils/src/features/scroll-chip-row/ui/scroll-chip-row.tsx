import { Array as Arr, Option, String as Str, pipe } from "effect";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { pageDistance, revealOffset } from "#/features/scroll-chip-row/model/chip-offset.ts";
import { INLINE_EDGE } from "#/features/scroll-chip-row/model/inline-edge.ts";
import type { InlineEdge } from "#/features/scroll-chip-row/model/inline-edge.ts";

import { ChipRowArrow } from "./chip-row-arrow.tsx";

const CURRENT = '[aria-current]:not([aria-current="false"]), [aria-pressed="true"]';

const OBSERVED = {
  subtree: true,
  childList: true,
  attributeFilter: ["aria-current", "aria-pressed"],
};

const ROW = '[data-slot="skerm-row"]';

const SCROLLER = '[data-slot="skerm-scroller"]';

const PIXELS = "px";

const BACKWARD = -1;

const FORWARD = 1;

const DIRECTIONS = { start: BACKWARD, end: FORWARD } as const;

const marginOf = (scroller: HTMLElement): number =>
  pipe(getComputedStyle(scroller).scrollPaddingInlineStart, Str.replace(PIXELS, ""), Number);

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

const revealCurrent = (scroller: HTMLElement, chip: Element | null): void => {
  if (chip instanceof HTMLElement) {
    revealChip(scroller, chip);
  }
};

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
