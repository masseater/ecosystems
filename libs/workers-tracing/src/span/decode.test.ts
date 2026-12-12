import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, Predicate, pipe } from "effect";
import { array, constantFrom, integer, record } from "fast-check";

import { TRACE_VERIFY_HEADER, markedAt, verifyMarkerAt } from "./attributes.ts";
import { spanOf } from "./decode.ts";

/** @hime5 workers-tracing.test.decode.runs */
const RUNS = 100;

/** @hime5 workers-tracing.test.decode.one */
const ONE = 1;

/** @hime5 workers-tracing.test.decode.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-tracing.test.decode.authority */
const AUTHORITY = "libs/workers-tracing/AGENTS.md and masseater/masseater.dev#2310";

/** @hime5 workers-tracing.test.decode.id-radix */
const ID_RADIX = 36;

/** @hime5 workers-tracing.test.decode.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 workers-tracing.test.decode.token-chars */
const TOKEN_CHARS: readonly string[] = ["a", "b", "c", "d", "e", "f", "0", "1", "2", "3"];

/** @hime5 workers-tracing.test.decode.token-arb */
const tokenArb = array(constantFrom(...TOKEN_CHARS), { minLength: 4, maxLength: 10 }).map((chars) =>
  Arr.join(chars, ""),
);

/** @hime5 workers-tracing.test.decode.service-arb */
const serviceArb = constantFrom("web", "api", "portfolio", "mirucord", "task-cache");

/** @hime5 workers-tracing.test.decode.span-name-arb */
const spanNameArb = constantFrom(
  "GET /",
  "POST /api",
  "d1_all",
  "kv.get",
  "invite.load",
  "auth.me",
);

/** @hime5 workers-tracing.test.decode.status-arb */
const statusArb = constantFrom("OK", "ERROR", "ok");

/** @hime5 workers-tracing.test.decode.check-spec */
type CheckSpec = readonly [checkpoint: string, law: string, expected: unknown];

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const verifyAll = (observations: readonly Observation[], specs: readonly CheckSpec[]): Verdict => {
  for (const [checkpoint, law, expected] of specs) {
    const violation = differs(checkpoint, law, observedAt(observations, checkpoint), expected);
    if (Predicate.isNotUndefined(violation)) {
      return violation;
    }
  }
  return pass;
};

/** @hime5 workers-tracing.test.decode.native-plan */
interface NativePlan {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId: string;
  readonly service: string;
  readonly spanName: string;
  readonly startMs: number;
  readonly durationMs: number;
  readonly status: string;
  readonly marker: string;
}

const buildNativeRow = (plan: NativePlan): unknown => {
  const markerValue = `workers-traces.${plan.marker}`;
  return {
    timestamp: plan.startMs,
    $metadata: {
      traceId: plan.traceId,
      spanId: plan.spanId,
      parentSpanId: plan.parentSpanId,
      service: plan.service,
      message: plan.spanName,
      duration: plan.durationMs,
      status: plan.status,
    },
    $workers: {
      scriptName: plan.service,
      event: {
        request: {
          url: `https://example.com/?${markerValue}=1`,
          headers: { [TRACE_VERIFY_HEADER]: markerValue },
        },
      },
    },
    source: {
      name: plan.spanName,
      attributes: { "http.request.header.x-trace-verify": [markerValue] },
    },
  };
};

const buildStructuredRow = (plan: NativePlan): unknown => ({
  source: {
    message: "otlp.span",
    annotations: {
      service: plan.service,
      traceId: plan.traceId,
      spanId: `s-${plan.spanId}`,
      spanName: plan.spanName,
      startTimeUnixNano: (BigInt(plan.startMs) * NANOS_PER_MILLI).toString(),
      endTimeUnixNano: (BigInt(plan.startMs + plan.durationMs) * NANOS_PER_MILLI).toString(),
      attributes: { url: { full: `https://example.com/?workers-traces.${plan.marker}=1` } },
    },
  },
});

oracleProperty({
  id: "workers-tracing.span.span-of-native-otel",
  owns: ["src/span/decode.ts#spanOf"],
  law: {
    statement:
      "spanOf decodes native Cloudflare otel dataset rows and structured otlp.span rows into ReceivedSpan while returning Option.none() for malformed events.",
    authority: AUTHORITY,
    limits:
      "Evaluated on generated native otel rows, structured attribute rows, and malformed inputs.",
  },
  histories: {
    arbitrary: record({
      traceId: tokenArb,
      spanId: tokenArb,
      parentSpanId: tokenArb,
      service: serviceArb,
      spanName: spanNameArb,
      startMs: integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      durationMs: integer({ min: 1, max: 5000 }),
      status: statusArb,
      marker: tokenArb,
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    nativeSummary: {
      traceId: plan.traceId,
      spanId: plan.spanId,
      parentSpanId: plan.parentSpanId,
      service: plan.service,
      spanName: plan.spanName,
      durationMs: plan.durationMs,
      status: plan.status,
      verifyMarker: `workers-traces.${plan.marker}`,
      requestUrl: `https://example.com/?workers-traces.${plan.marker}=1`,
    },
    structuredSpanId: `s-${plan.spanId}`,
    plainTextNone: true,
    missingIdsNone: true,
  }),
  driver: (plan, observe) => {
    const nativeSummary = pipe(
      spanOf(buildNativeRow(plan)),
      Option.map((span) => ({
        traceId: span.traceId,
        spanId: span.spanId,
        parentSpanId: span.parentSpanId,
        service: span.service,
        spanName: span.spanName,
        durationMs: span.durationMs,
        status: span.status,
        verifyMarker: span.verifyMarker,
        requestUrl: span.requestUrl,
      })),
      Option.getOrNull,
    );
    const structuredSpanId = pipe(
      spanOf(buildStructuredRow(plan)),
      Option.map((span) => span.spanId),
      Option.getOrNull,
    );
    observe("nativeSummary", nativeSummary);
    observe("structuredSpanId", structuredSpanId);
    observe("plainTextNone", Option.isNone(spanOf({ source: "plain text" })));
    observe("missingIdsNone", Option.isNone(spanOf({ source: { message: "something else" } })));
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [
      ["nativeSummary", "native otel row fields are preserved", expected.nativeSummary],
      ["structuredSpanId", "structured otlp.span row decodes spanId", expected.structuredSpanId],
      ["plainTextNone", "plain text source decodes to None", expected.plainTextNone],
      ["missingIdsNone", "incomplete event without IDs decodes to None", expected.missingIdsNone],
    ]),
});

oracleProperty({
  id: "workers-tracing.span.verify-marker-and-url",
  owns: ["src/span/attributes.ts#verifyMarkerAt", "src/span/attributes.ts#markedAt"],
  law: {
    statement:
      "verifyMarkerAt formats a base36 timestamp marker and markedAt appends it as a query parameter while preserving existing parameters.",
    authority: AUTHORITY,
    limits: "Evaluated on generated epoch millisecond timestamps and query page integers.",
  },
  histories: {
    arbitrary: record({
      sentAt: integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      page: integer({ min: 1, max: 99 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const marker = `workers-traces.${plan.sentAt.toString(ID_RADIX)}`;
    return {
      marker,
      markedUrl: `https://example.com/?page=${String(plan.page)}&${marker}=1`,
    };
  },
  driver: (plan, observe) => {
    observe("marker", verifyMarkerAt(plan.sentAt));
    observe("markedUrl", markedAt(plan.sentAt)(`https://example.com/?page=${String(plan.page)}`));
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [
      ["marker", "verifyMarkerAt encodes timestamp in base36", expected.marker],
      ["markedUrl", "markedAt appends marker query parameter", expected.markedUrl],
    ]),
});
