import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { clock } from "#/clock.ts";

/**
 * Percentage of the ruler width that the full song spans.
 * @hime5 desktop-shell.ruler.full-width-percent
 */
const WHOLE = 100;

/**
 * Longest song in seconds that still gets the finer tick spacing.
 * @hime5 desktop-shell.ruler.short-song-seconds
 */
const SHORT_SONG = 600;

/**
 * Seconds between labels on a short song.
 * @hime5 desktop-shell.ruler.short-step
 */
const SHORT_STEP = 30;

/**
 * Seconds between labels on a long song.
 * @hime5 desktop-shell.ruler.long-step
 */
const LONG_STEP = 60;

/**
 * First label time, also the length at which a song has nothing to label.
 * @hime5 desktop-shell.ruler.first-tick
 */
const FIRST = 0;

/** Picks the label spacing so the ruler stays readable for any song length. */
const stepFor = (duration: number): number => {
  if (duration <= SHORT_SONG) {
    return SHORT_STEP;
  }
  return LONG_STEP;
};

/** Time labels laid out under the timeline track. */
export const Ruler = ({ duration }: Readonly<{ duration: number }>): ReactNode => {
  if (duration <= FIRST) {
    return false;
  }
  const step = stepFor(duration);
  const ticks = pipe(
    Arr.range(FIRST, Math.floor(duration / step)),
    Arr.map((index) => index * step),
  );
  return (
    <svg className="h-4 w-full overflow-visible" aria-hidden>
      {pipe(
        ticks,
        Arr.map((seconds) => (
          <text
            key={seconds}
            x={`${(seconds / duration) * WHOLE}%`}
            y="75%"
            className="fill-muted-foreground font-mono text-xs tabular-nums"
          >
            {clock(seconds)}
          </text>
        )),
      )}
    </svg>
  );
};
