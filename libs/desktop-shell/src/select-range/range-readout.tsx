import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import type { ReactNode } from "react";

import { preciseClock } from "#/clock.ts";
import { rangeAtom } from "#/select-range/range.ts";

/** @hime5 desktop-shell.range-readout.digits Decimal places shown for a selection's length in seconds. */
const DIGITS = 1;

/** @hime5 desktop-shell.range-readout.empty Dash shown when no stretch of the media is selected. */
const EMPTY = "–";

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
