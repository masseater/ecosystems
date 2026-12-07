import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { MARK_LANE, PLAY_LANE } from "#/select-range/lanes.ts";
import type { Span, Tone } from "#/select-range/range.ts";
import { SpanRect } from "#/select-range/span-rect.tsx";

/** Vertical position and height of a strip on the timeline. */
type Lane = Readonly<{ y: string; height: string }>;

/**
 * Dashed outline that sets guessed spans apart from confirmed ones.
 * @hime5 desktop-shell.spans-layer.guess-style
 */
const GUESS = "fill-none [stroke-dasharray:4_3] stroke-[1.5]";

/**
 * Lane and styling for each tone of span on the timeline.
 * @hime5 desktop-shell.spans-layer.tone-look
 */
const LOOK: Readonly<Record<Tone, Readonly<{ lane: Lane; className: string }>>> = {
  plain: { lane: MARK_LANE, className: "fill-foreground/70" },
  warn: { lane: MARK_LANE, className: "fill-destructive/70" },
  faint: { lane: MARK_LANE, className: "fill-muted-foreground/30" },
  guess: { lane: PLAY_LANE, className: `${GUESS} stroke-foreground` },
  "guess-warn": { lane: PLAY_LANE, className: `${GUESS} stroke-destructive` },
};

/** Draws every span on the timeline in the lane and style of its tone. */
export const SpansLayer = ({
  spans,
  duration,
}: Readonly<{ spans: readonly Span[]; duration: number }>): ReactNode =>
  pipe(
    spans,
    Arr.map((span) => (
      <SpanRect
        key={span.key}
        from={span.from}
        to={span.to}
        duration={duration}
        lane={LOOK[span.tone].lane}
        className={LOOK[span.tone].className}
      />
    )),
  );
