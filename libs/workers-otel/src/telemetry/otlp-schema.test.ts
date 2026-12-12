import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Match, Option, pipe } from "effect";
import { constantFrom, integer, record, string } from "fast-check";

import { decodeLogs, decodeMetrics, decodeSpans } from "./otlp-schema.ts";

/** @hime5 workers-otel.test.otlp-schema.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.otlp-schema.one */
const ONE = 1;

/** @hime5 workers-otel.test.otlp-schema.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.otlp-schema.authority */
const AUTHORITY =
  "libs/workers-otel/src/telemetry/otlp-schema.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.otlp-schema.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.otlp-schema.payload-arb */
const payloadArb = record({
  traceId: string({ minLength: 1, maxLength: 16 }),
  spanId: string({ minLength: 1, maxLength: 16 }),
  spanName: string({ minLength: 1, maxLength: 16 }),
  logBody: string({ minLength: 1, maxLength: 16 }),
  metricName: string({ minLength: 1, maxLength: 16 }),
  metricKind: constantFrom("histogram", "sum", "gauge"),
  count: integer({ min: 1, max: 100 }),
  serviceName: string({ minLength: 1, maxLength: 16 }),
});

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

oracleProperty({
  id: "workers-otel.telemetry.otlp-schema",
  owns: [
    "src/telemetry/otlp-schema.ts#decodeSpans",
    "src/telemetry/otlp-schema.ts#decodeLogs",
    "src/telemetry/otlp-schema.ts#decodeMetrics",
  ],
  law: {
    statement:
      "Bare OTLP spans and logs receive deterministic empty defaults, and metrics carry their data-point kind label along with resource and scope metadata.",
    authority: AUTHORITY,
    limits: "Valid OTLP JSON envelopes for spans, logs, and metrics.",
  },
  histories: {
    arbitrary: payloadArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    span: {
      traceId: plan.traceId,
      spanId: plan.spanId,
      name: plan.spanName,
      kind: "SPAN_KIND_UNSPECIFIED",
      startTimeUnixNano: "0",
      endTimeUnixNano: "0",
      attributes: {},
      events: [],
      links: [],
      status: {},
      resource: {},
      scope: { name: "" },
    },
    log: {
      body: plan.logBody,
      attributes: {},
      resource: {},
      scope: { name: "" },
    },
    metricType: plan.metricKind,
    metricService: plan.serviceName,
  }),
  driver: (plan, observe) =>
    Effect.gen(function* decodeAll() {
      const spans = yield* decodeSpans({
        resourceSpans: [
          {
            scopeSpans: [
              { spans: [{ traceId: plan.traceId, spanId: plan.spanId, name: plan.spanName }] },
            ],
          },
        ],
      });
      const logs = yield* decodeLogs({
        resourceLogs: [{ scopeLogs: [{ logRecords: [{ body: plan.logBody }] }] }],
      });
      const metricPayload = Match.value(plan.metricKind).pipe(
        Match.when("histogram", () => ({ histogram: { dataPoints: [{ count: plan.count }] } })),
        Match.when("sum", () => ({ sum: { dataPoints: [{ asInt: String(plan.count) }] } })),
        Match.when("gauge", () => ({ gauge: { dataPoints: [{ asInt: String(plan.count) }] } })),
        Match.exhaustive,
      );
      const metrics = yield* decodeMetrics({
        resourceMetrics: [
          {
            resource: { attributes: { "service.name": plan.serviceName } },
            scopeMetrics: [
              {
                scope: { name: "m", version: "1" },
                metrics: [{ name: plan.metricName, unit: "ms", ...metricPayload }],
              },
            ],
          },
        ],
      });
      const firstMetric = Arr.head(metrics);
      observe("summary", {
        span: Option.getOrNull(Arr.head(spans)),
        log: Option.getOrNull(Arr.head(logs)),
        metricType: pipe(
          firstMetric,
          Option.map((metric) => metric.type),
          Option.getOrNull,
        ),
        metricService: pipe(
          firstMetric,
          Option.map((metric) => metric.resource["service.name"]),
          Option.getOrNull,
        ),
      });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "decoded OTLP signals match defaults and kind labels",
      expected,
    }),
});
