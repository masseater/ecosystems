import { toJson } from "@bufbuild/protobuf";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, DateTime, Option, pipe } from "effect";

import { ExportTraceServiceRequestSchema } from "#/otlp-proto/index.ts";

import type { TailEvent } from "./index.ts";
import { invocationOf, tracesOf } from "./index.ts";

/** @hime5 workers-otel.test.int64.checkpoint */
const CHECKPOINT = "attribute";

/** @hime5 workers-otel.test.int64.name */
const NAME = "size";

/** @hime5 workers-otel.test.int64.trace-id */
const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

/** @hime5 workers-otel.test.int64.span-id */
const SPAN_ID = "b7ad6b7169203331";

/** @hime5 workers-otel.test.int64.start */
const START = 0;

/** @hime5 workers-otel.test.int64.least */
const LEAST = -9_223_372_036_854_775_808n;

/** @hime5 workers-otel.test.int64.over */
const OVER = 9_223_372_036_854_775_808n;

/** @hime5 workers-otel.test.int64.number */
type Exported = Readonly<{
  value: number | bigint;
  as: Readonly<{ case: string; value: unknown }>;
}>;

/** @hime5 workers-otel.test.int64.numbers */
const NUMBERS: readonly Exported[] = [
  { value: LEAST, as: { case: "intValue", value: LEAST } },
  { value: OVER, as: { case: "stringValue", value: String(OVER) } },
  { value: 1, as: { case: "intValue", value: 1n } },
  { value: 1.5, as: { case: "doubleValue", value: 1.5 } },
  { value: 1e20, as: { case: "doubleValue", value: 1e20 } },
];

/** @hime5 workers-otel.test.int64.shared */
const SHARED = {
  invocationId: "invocation",
  timestamp: DateTime.toDateUtc(DateTime.makeUnsafe(START)),
  sequence: START,
};

const eventsWith = (value: number | bigint): readonly TailEvent[] => [
  {
    ...SHARED,
    spanContext: { traceId: TRACE_ID },
    event: {
      type: "onset",
      spanId: SPAN_ID,
      executionModel: "stateless",
      info: { type: "fetch", method: "GET", url: "https://example.com/", headers: [] },
    },
  },
  {
    ...SHARED,
    spanContext: { traceId: TRACE_ID, spanId: SPAN_ID },
    event: { type: "attributes", info: [{ name: NAME, value }] },
  },
];

const exported = (value: number | bigint): unknown => {
  const request = pipe(eventsWith(value), invocationOf("w"), tracesOf);
  toJson(ExportTraceServiceRequestSchema, request);
  return pipe(
    request.resourceSpans,
    Arr.flatMap(({ scopeSpans }) => scopeSpans),
    Arr.flatMap(({ spans }) => spans),
    Arr.flatMap(({ attributes }) => attributes),
    Arr.findFirst(({ key }) => key === NAME),
    Option.flatMapNullishOr((attribute) => attribute.value),
    Option.map(({ value: { case: kind, value: written } }) => ({ case: kind, value: written })),
    Option.getOrNull,
  );
};

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "workers-otel.export-tail.traces-of-numbers",
  owns: ["src/export-tail/tail-otlp.ts#tracesOf"],
  law: {
    statement:
      "Any number of an attribute is exported: whole numbers within int64 as intValue, bigints beyond it as text, other numbers as doubleValue.",
    authority: "OpenTelemetry protocol, AnyValue",
    limits: "One attribute on one span.",
  },
  histories: { enumerated: NUMBERS },
  model: ({ as }) => as,
  driver: ({ value }, observe) => {
    observe(CHECKPOINT, exported(value));
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "the number is exported", valuesIn(observations), [expected]) ?? pass,
});
