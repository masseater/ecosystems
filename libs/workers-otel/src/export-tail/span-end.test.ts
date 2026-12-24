import type { TailStream } from "@cloudflare/workers-types/index.ts";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, DateTime, Option, pipe } from "effect";

import type { TailEvent } from "./index.ts";
import { invocationOf, tracesOf } from "./index.ts";

/** @hime5 workers-otel.test.span-end.checkpoint */
const CHECKPOINT = "spans";

/** @hime5 workers-otel.test.span-end.trace-id */
const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

/** @hime5 workers-otel.test.span-end.request-id */
const REQUEST_ID = "b7ad6b7169203331";

/** @hime5 workers-otel.test.span-end.child-id */
const CHILD_ID = "00f067aa0ba902b7";

/** @hime5 workers-otel.test.span-end.opened-at */
const OPENED_AT = 2;

/** @hime5 workers-otel.test.span-end.ended-at */
const ENDED_AT = 9;

/** @hime5 workers-otel.test.span-end.start */
const START = 0;

/** @hime5 workers-otel.test.span-end.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 workers-otel.test.span-end.failures */
const FAILURES: readonly TailStream.EventOutcome[] = ["exception", "exceededCpu", "internalError"];

/** @hime5 workers-otel.test.span-end.outcomes */
const OUTCOMES: readonly TailStream.EventOutcome[] = [
  "ok",
  "canceled",
  "responseStreamDisconnected",
  ...FAILURES,
];

const at = (
  milli: number,
  spanContext: TailStream.SpanContext,
  event: TailEvent["event"],
): TailEvent => ({
  invocationId: "invocation",
  timestamp: DateTime.toDateUtc(DateTime.makeUnsafe(milli)),
  sequence: milli,
  spanContext,
  event,
});

const eventsWith = (outcome: TailStream.EventOutcome): readonly TailEvent[] => {
  const own: TailStream.SpanContext = { traceId: TRACE_ID, spanId: REQUEST_ID };
  return [
    at(
      START,
      { traceId: TRACE_ID },
      {
        type: "onset",
        spanId: REQUEST_ID,
        executionModel: "stateless",
        info: { type: "fetch", method: "GET", url: "https://example.com/", headers: [] },
      },
    ),
    at(OPENED_AT, own, { type: "spanOpen", name: "left open", spanId: CHILD_ID }),
    at(ENDED_AT, own, { type: "outcome", outcome, cpuTime: START, wallTime: START }),
  ];
};

/** @hime5 workers-otel.test.span-end.unset */
const UNSET = 0;

/** @hime5 workers-otel.test.span-end.error */
const ERROR = 2;

const statusFor = (outcome: TailStream.EventOutcome): number => {
  if (Arr.contains(FAILURES, outcome)) {
    return ERROR;
  }
  return UNSET;
};

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

const codeOf = (status: Readonly<{ code: number }> | undefined): number =>
  pipe(
    Option.fromUndefinedOr(status),
    Option.match({ onNone: () => UNSET, onSome: ({ code }) => code }),
  );

const endsOf = (outcome: TailStream.EventOutcome): unknown =>
  pipe(
    pipe(eventsWith(outcome), invocationOf("w"), tracesOf).resourceSpans,
    Arr.flatMap(({ scopeSpans }) => scopeSpans),
    Arr.flatMap(({ spans }) => spans),
    Arr.map(({ endTimeUnixNano, status }) => ({ end: endTimeUnixNano, code: codeOf(status) })),
  );

oracleProperty({
  id: "workers-otel.export-tail.span-end",
  owns: ["src/export-tail/tail-events.ts#invocationOf", "src/export-tail/tail-otlp.ts#tracesOf"],
  law: {
    statement:
      "A visitor who leaves does not make the request an error, and a span that is still open when the invocation ends lasts until that end.",
    authority: "skills/assert-telemetry-in-tests/SKILL.md",
    limits: "One request with one child span that is never closed.",
  },
  histories: { enumerated: OUTCOMES },
  model: (outcome) => [
    { end: BigInt(ENDED_AT) * NANOS_PER_MILLI, code: statusFor(outcome) },
    { end: BigInt(ENDED_AT) * NANOS_PER_MILLI, code: UNSET },
  ],
  driver: (outcome, observe) => {
    observe(CHECKPOINT, endsOf(outcome));
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "ends and statuses", valuesIn(observations), [expected]) ?? pass,
});
