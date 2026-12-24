import { clock } from "@r_masseater/quinvaro";
import { Array as Arr, pipe } from "effect";
import type { ReactNode } from "react";

/** @hime5 desktop-shell.ruler.full-width-percent */
const WHOLE = 100;

/** @hime5 desktop-shell.ruler.short-song-seconds */
const SHORT_SONG = 600;

/** @hime5 desktop-shell.ruler.short-step */
const SHORT_STEP = 30;

/** @hime5 desktop-shell.ruler.double */
const DOUBLE = 2;

/** @hime5 desktop-shell.ruler.first-tick */
const FIRST = 0;

const stepFor = (duration: number): number =>
  SHORT_STEP * DOUBLE ** Math.max(Math.ceil(Math.log2(duration / SHORT_SONG)), FIRST);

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
