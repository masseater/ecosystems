import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import type { ReactNode } from "react";

import { preciseClock } from "#/clock.ts";
import { rangeAtom } from "#/select-range/range.ts";

/**
 * Decimal places shown for a selection's length in seconds.
 * @hime5 desktop-shell.range-readout.digits
 */
const DIGITS = 1;

/**
 * Dash shown when no stretch of the media is selected.
 * @hime5 desktop-shell.range-readout.empty
 */
const EMPTY = "–";

/**
 * Shows the selected stretch's start and end times and its length, or a dash when nothing is
 * selected.
 */
export const RangeReadout = (): ReactNode =>
  Option.match(useAtomValue(rangeAtom), {
    onNone: () => <p className="text-muted-foreground font-mono text-sm tabular-nums">{EMPTY}</p>,
    onSome: ({ from, to }) => (
      <p className="flex items-baseline justify-between font-mono text-sm tabular-nums">
        <span>{`${preciseClock(from)}–${preciseClock(to)}`}</span>
        <span className="text-muted-foreground text-xs">{`${(to - from).toFixed(DIGITS)} 秒`}</span>
      </p>
    ),
  });
