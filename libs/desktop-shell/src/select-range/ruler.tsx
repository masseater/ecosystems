import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

import { clock } from "#/clock.ts";

/** @hime5 desktop-shell.ruler.full-width-percent Percentage of the ruler width that the full song spans. */
const WHOLE = 100;

/** @hime5 desktop-shell.ruler.short-song-seconds Longest song in seconds that still gets the finer tick spacing. */
const SHORT_SONG = 600;

/** @hime5 desktop-shell.ruler.short-step Seconds between labels on a short song. */
const SHORT_STEP = 30;

/** @hime5 desktop-shell.ruler.long-step Seconds between labels on a long song. */
const LONG_STEP = 60;

/** @hime5 desktop-shell.ruler.first-tick First label time, also the length at which a song has nothing to label. */
const FIRST = 0;

const stepFor = (duration: number): number => {
  if (duration <= SHORT_SONG) {
    return SHORT_STEP;
  }
  return LONG_STEP;
};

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
