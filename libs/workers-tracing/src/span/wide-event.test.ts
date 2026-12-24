import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { Array as Arr, Option, pipe } from "effect";
import { array, constantFrom, integer, record } from "fast-check";

import { render } from "./trace-tree.ts";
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
      "wideEventSpansOf builds the route span of a wide_event whose spans key is missing, because Workers Logs drops the empty spans array of a request that ran no Effect span. The span starts where the request did, although the event carries the time it ended.",
    authority: AUTHORITY,
    limits:
      "Evaluated on generated Workers Logs rows that carry the wide_event in source.annotations.",
  },
  histories: {
    arbitrary: record({
      traceId: tokenArb,
      eventId: tokenArb,
      service: constantFrom("web", "mirucord-web", "portfolio"),
      method: constantFrom("GET", "POST"),
      route: constantFrom("/", "/api/gateway", "/mcp"),
      marker: tokenArb,
      timestampMs: integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      durationMs: integer({ min: 0, max: 5000 }),
      streamMs: integer({ min: 0, max: 5000 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => [
    {
      traceId: plan.traceId,
      spanId: `${plan.traceId}:wide:${plan.eventId}`,
      spanName: `${plan.method} ${plan.route}`,
      service: plan.service,
      startTimeUnixNano:
        BigInt(plan.timestampMs - plan.durationMs - plan.streamMs) * NANOS_PER_MILLI,
      durationMs: plan.durationMs,
      status: "ok",
      verifyMarker: plan.marker,
    },
  ],
  driver: (plan, observe) => {
    observe(
      CHECKPOINT,
      wideEventSpansOf({
        $metadata: { id: plan.eventId, service: plan.service, traceId: plan.traceId },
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
            streamMs: plan.streamMs,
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

/** @hime5 workers-tracing.test.wide-event.services */
const SERVICES: readonly string[] = ["web", "api"];

const eventOf = (service: string): unknown => ({
  source: {
    annotations: {
      event: "wide_event",
      service,
      traceId: "trace",
      timestampMs: 1_700_000_000_000,
      durationMs: 5,
      route: "/",
      method: "GET",
      spans: [{ name: `${service}.load`, durationMs: 1 }],
    },
  },
});

oracleProperty({
  id: "workers-tracing.span.wide-events-of-one-trace",
  owns: ["src/span/trace-tree.ts#render", "src/span/wide-event.ts#wideEventSpansOf"],
  law: {
    statement:
      "The events that several Workers write in one trace each keep their own spans in the tree.",
    authority: AUTHORITY,
    limits: "Two Workers with one span each, rows without an event id.",
  },
  histories: { enumerated: [SERVICES] },
  model: () =>
    Arr.join(
      [
        "trace trace web",
        "  GET / (5 ms)",
        "    web.load (1 ms)",
        "  GET / (5 ms)",
        "    api.load (1 ms)",
      ],
      "\n",
    ),
  driver: (services, observe) => {
    const spans = pipe(services, Arr.map(eventOf), Arr.flatMap(wideEventSpansOf));
    observe(CHECKPOINT, render(spans));
  },
  check: (_plan, observations, expected) =>
    differs(
      CHECKPOINT,
      "each event keeps its spans",
      pipe(
        observations,
        Arr.map(({ value }) => value),
      ),
      [expected],
    ) ?? pass,
});
