import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Option, Tracer, pipe } from "effect";

import { SpanTimeline, spansAt } from "./span-timeline.ts";
import type { TimelineWindow } from "./span-timeline.ts";

/** @hime5 node-repo.test.span-timeline.trace-id */
const TRACE_ID = "11111111111111111111111111111111";

const spanOf = (spanId: string): Tracer.AnySpan =>
  Tracer.externalSpan({ traceId: TRACE_ID, spanId });

/** @hime5 node-repo.test.span-timeline.opening-span */
const OPENING_SPAN = spanOf("1000000000000000");

/** @hime5 node-repo.test.span-timeline.later-span */
const LATER_SPAN = spanOf("2000000000000000");

/** @hime5 node-repo.test.span-timeline.closing-span */
const CLOSING_SPAN = spanOf("3000000000000000");

/** @hime5 node-repo.test.span-timeline.no-span */
const NO_SPAN = Option.getOrUndefined(Option.none<Tracer.AnySpan>());

/** @hime5 node-repo.test.span-timeline.moment */
interface Moment {
  readonly at: number;
  readonly span: Tracer.AnySpan | undefined;
}

/** @hime5 node-repo.test.span-timeline.scenario */
interface Scenario {
  readonly observed: readonly Moment[];
  readonly end: number;
}

const windowsOf = (scenarios: readonly Scenario[]): TimelineWindow[] => {
  let time = 0;
  const timeline = new SpanTimeline(() => time);
  return pipe(
    scenarios,
    Arr.map(({ observed, end }) => {
      for (const { at, span } of observed) {
        time = at;
        timeline.observe(span);
      }
      time = end;
      return timeline.take();
    }),
  );
};

const spansOfWindows = (
  windows: readonly TimelineWindow[],
  samples: readonly Moment[],
): (Tracer.AnySpan | undefined)[][] => {
  const times = pipe(
    samples,
    Arr.map(({ at }) => at),
  );
  return pipe(
    windows,
    Arr.map((window) => spansAt(window, times)),
  );
};

const spansOf = (moments: readonly Moment[]): (Tracer.AnySpan | undefined)[] =>
  pipe(
    moments,
    Arr.map(({ span }) => span),
  );

const changedSpans = (windows: readonly TimelineWindow[]): (Tracer.AnySpan | undefined)[][] =>
  pipe(
    windows,
    Arr.map(({ changes }) =>
      pipe(
        changes,
        Arr.map(({ span }) => span),
      ),
    ),
  );

/** @hime5 node-repo.test.span-timeline.switching */
const SWITCHING: readonly Scenario[] = [
  {
    observed: [
      { at: 0.5, span: OPENING_SPAN },
      { at: 3.2, span: LATER_SPAN },
      { at: 7.9, span: NO_SPAN },
    ],
    end: 10,
  },
];

/** @hime5 node-repo.test.span-timeline.switching-samples */
const SWITCHING_SAMPLES: readonly Moment[] = [
  { at: 0.1, span: OPENING_SPAN },
  { at: 2.9, span: OPENING_SPAN },
  { at: 3.5, span: LATER_SPAN },
  { at: 8, span: NO_SPAN },
  { at: 12, span: NO_SPAN },
];

/** @hime5 node-repo.test.span-timeline.same-millisecond */
const SAME_MILLISECOND: readonly Scenario[] = [
  {
    observed: [
      { at: 1.2, span: OPENING_SPAN },
      { at: 1.5, span: LATER_SPAN },
      { at: 1.9, span: CLOSING_SPAN },
    ],
    end: 3,
  },
];

/** @hime5 node-repo.test.span-timeline.two-windows */
const TWO_WINDOWS: readonly Scenario[] = [
  { observed: [{ at: 1, span: OPENING_SPAN }], end: 2 },
  { observed: [], end: 2.5 },
];

/** @hime5 node-repo.test.span-timeline.repeated */
const REPEATED: readonly Scenario[] = [
  {
    observed: [
      { at: 1, span: OPENING_SPAN },
      { at: 5, span: OPENING_SPAN },
    ],
    end: 6,
  },
];

describe("SpanTimeline", () => {
  it("attributes each moment to the span that ran last in its millisecond", () => {
    const windows = windowsOf(SWITCHING);

    expect(spansOfWindows(windows, SWITCHING_SAMPLES)).toStrictEqual([spansOf(SWITCHING_SAMPLES)]);
  });

  it("keeps only the last span of each millisecond", () => {
    expect(changedSpans(windowsOf(SAME_MILLISECOND))).toStrictEqual([[CLOSING_SPAN]]);
  });

  it("starts the next window with the span that was running", () => {
    const initials = pipe(
      windowsOf(TWO_WINDOWS),
      Arr.map(({ initial }) => initial),
    );

    expect(initials).toStrictEqual([NO_SPAN, OPENING_SPAN]);
  });

  it("records a span once while it keeps running", () => {
    expect(changedSpans(windowsOf(REPEATED))).toStrictEqual([[OPENING_SPAN]]);
  });
});
