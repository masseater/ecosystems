import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import type { ReactNode } from "react";

import { HEAD, WHOLE_LANE } from "#/select-range/lanes.ts";
import { rangeAtom } from "#/select-range/range.ts";
import { SpanRect } from "#/select-range/span-rect.tsx";

/** Highlights the range currently selected on the timeline, if any. */
export const RangeLayer = ({ duration }: Readonly<{ duration: number }>): ReactNode =>
  Option.match(useAtomValue(rangeAtom), {
    onNone: () => false,
    onSome: ({ from, to }) => (
      <SpanRect
        from={from}
        to={Math.max(to, from + HEAD)}
        duration={duration}
        lane={WHOLE_LANE}
        className="fill-primary/15 stroke-primary"
      />
    ),
  });
