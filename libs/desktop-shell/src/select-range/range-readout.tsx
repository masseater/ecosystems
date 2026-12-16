import { useAtomValue } from "@effect/atom-react";
import { preciseClock } from "@r_masseater/quinvaro/time";
import { Option } from "effect";
import type { ReactNode } from "react";

import { rangeAtom } from "#/select-range/range.ts";

/** @hime5 desktop-shell.range-readout.digits */
const DIGITS = 1;

/** @hime5 desktop-shell.range-readout.empty */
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
