import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { Array as Arr, Option, pipe } from "effect";
import { array, constantFrom, integer, record } from "fast-check";

import { wideEventSpansOf } from "./wide-event.ts";

/** @hime5 workers-tracing.test.wide-event.runs */
const RUNS = 100;

/** @hime5 workers-tracing.test.wide-event.first-seed */
const FIRST_SEED = 1;

/** @hime5 workers-tracing.test.wide-event.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIRST_SEED];

/** @hime5 workers-tracing.test.wide-event.authority */
const AUTHORITY = "libs/workers-tracing/AGENTS.md and masseater/mirucord#1038";

/** @hime5 workers-tracing.test.wide-event.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 workers-tracing.test.wide-event.checkpoint */
const CHECKPOINT = "spans";

/** @hime5 workers-tracing.test.wide-event.token-chars */
const TOKEN_CHARS: readonly string[] = ["a", "b", "c", "d", "e", "f", "0", "1", "2", "3"];

/** @hime5 workers-tracing.test.wide-event.token-arb */
const tokenArb = array(constantFrom(...TOKEN_CHARS), { minLength: 4, maxLength: 10 }).map((chars) =>
  Arr.join(chars, ""),
);

oracleProperty({
  id: "workers-tracing.span.wide-event-without-spans",
  owns: ["src/span/wide-event.ts#wideEventSpansOf"],
  law: {
    statement:
      "wideEventSpansOf builds the route span of a wide_event whose spans key is missing, because Workers Logs drops the empty spans array of a request that ran no Effect span.",
    authority: AUTHORITY,
    limits:
      "Evaluated on generated Workers Logs rows that carry the wide_event in source.annotations.",
  },
  histories: {
    arbitrary: record({
      traceId: tokenArb,
      service: constantFrom("web", "mirucord-web", "portfolio"),
      method: constantFrom("GET", "POST"),
      route: constantFrom("/", "/api/gateway", "/mcp"),
      marker: tokenArb,
      timestampMs: integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      durationMs: integer({ min: 0, max: 5000 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => [
    {
      traceId: plan.traceId,
      spanId: `${plan.traceId}:wide`,
      spanName: `${plan.method} ${plan.route}`,
      service: plan.service,
      startTimeUnixNano: BigInt(plan.timestampMs) * NANOS_PER_MILLI,
      durationMs: plan.durationMs,
      status: "ok",
      verifyMarker: plan.marker,
    },
  ],
  driver: (plan, observe) => {
    observe(
      CHECKPOINT,
      wideEventSpansOf({
        $metadata: { service: plan.service, traceId: plan.traceId },
        source: {
          message: "wide_event",
          annotations: {
            event: "wide_event",
            service: plan.service,
            route: plan.route,
            method: plan.method,
            verifyMarker: plan.marker,
            statusCode: 200,
            durationMs: plan.durationMs,
            hasError: false,
            timestampMs: plan.timestampMs,
          },
        },
      }),
    );
  },
  check: (_plan, observations, expected) => {
    const observed = pipe(
      Arr.findFirst(observations, (observation) => observation.checkpoint === CHECKPOINT),
      Option.map((observation) => observation.value),
      Option.getOrUndefined,
    );
    return (
      differs(CHECKPOINT, "the route span is built without a spans key", observed, expected) ?? pass
    );
  },
});
