import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Option, Schema, pipe } from "effect";
import { double, integer, record, string } from "fast-check";

import {
  MAX_ANALYTICS_BLOBS,
  MAX_ANALYTICS_DOUBLES,
  MAX_ANALYTICS_INDEXES,
  MAX_INDEX_BYTES,
} from "./analytics-engine.ts";
import { toAnalyticsDataPoint, writeRequestMetric } from "./index.ts";

type AnalyticsEngineDataPoint = ReturnType<typeof toAnalyticsDataPoint>;
type RequestMetricInput = Parameters<typeof toAnalyticsDataPoint>[0];

/** @hime5 workers-otel.test.analytics-engine.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.analytics-engine.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.analytics-engine.one */
const ONE = 1;

/** @hime5 workers-otel.test.analytics-engine.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.analytics-engine.max-blobs */
const EXPECTED_MAX_BLOBS = 20;

/** @hime5 workers-otel.test.analytics-engine.max-doubles */
const EXPECTED_MAX_DOUBLES = 20;

/** @hime5 workers-otel.test.analytics-engine.max-indexes */
const EXPECTED_MAX_INDEXES = 1;

/** @hime5 workers-otel.test.analytics-engine.max-index-bytes */
const EXPECTED_MAX_INDEX_BYTES = 96;

/** @hime5 workers-otel.test.analytics-engine.authority */
const AUTHORITY =
  "masseater/masseater.dev#2310 Section 4 and Cloudflare Workers Analytics Engine limits";

/** @hime5 workers-otel.test.analytics-engine.encoder */
const encoder = new TextEncoder();

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.analytics-engine.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.analytics-engine.metric-arb */
const metricArb = record({
  route: string({ minLength: 1, maxLength: 64 }),
  status: integer({ min: 100, max: 599 }),
  durationMs: double({ min: -100, max: 60_000, noNaN: true, noDefaultInfinity: true }),
  cacheStatus: string({ minLength: 0, maxLength: 16 }),
  botCategory: string({ minLength: 0, maxLength: 24 }),
  service: string({ minLength: 1, maxLength: 140 }),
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

const clampZero = (value: number): number => {
  if (value <= ZERO) {
    return ZERO;
  }
  return value;
};

const runMetric = (plan: RequestMetricInput): Readonly<Record<string, unknown>> => {
  const written: AnalyticsEngineDataPoint[] = [];
  const point = toAnalyticsDataPoint(plan);
  const returned = writeRequestMetric(
    {
      writeDataPoint: (entry) => {
        written.push(entry);
      },
    },
    plan,
  );
  const indexBytes = encoder.encode(Option.getOrElse(Arr.head(point.indexes), () => "")).byteLength;
  const writtenJson = pipe(
    Arr.head(written),
    Option.flatMap(encodeJsonText),
    Option.getOrElse(() => ""),
  );
  const returnedJson = Option.getOrElse(encodeJsonText(returned), () => "");
  return {
    blobs: point.blobs,
    doubles: point.doubles,
    withinLimits:
      point.blobs.length <= MAX_ANALYTICS_BLOBS &&
      point.doubles.length <= MAX_ANALYTICS_DOUBLES &&
      point.indexes.length <= MAX_ANALYTICS_INDEXES &&
      indexBytes <= MAX_INDEX_BYTES,
    writtenMatches: written.length === ONE && writtenJson === returnedJson,
    limits: {
      blobs: MAX_ANALYTICS_BLOBS,
      doubles: MAX_ANALYTICS_DOUBLES,
      indexes: MAX_ANALYTICS_INDEXES,
      indexBytes: MAX_INDEX_BYTES,
    },
  };
};

oracleProperty({
  id: "workers-otel.analytics-engine.data-point",
  owns: [
    "src/analytics-engine/analytics-engine.ts#toAnalyticsDataPoint",
    "src/analytics-engine/analytics-engine.ts#writeRequestMetric",
  ],
  law: {
    statement:
      "toAnalyticsDataPoint produces <= 20 blobs, <= 20 doubles with non-negative durationMs, and <= 1 index of at most 96 UTF-8 bytes, and writeRequestMetric forwards that exact point.",
    authority: AUTHORITY,
    limits: "Finite status and duration values with UTF-8 string fields.",
  },
  histories: {
    arbitrary: metricArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    blobs: [plan.service, plan.route, plan.cacheStatus, plan.botCategory],
    doubles: [plan.status, clampZero(plan.durationMs)],
    withinLimits: true,
    writtenMatches: true,
    limits: {
      blobs: EXPECTED_MAX_BLOBS,
      doubles: EXPECTED_MAX_DOUBLES,
      indexes: EXPECTED_MAX_INDEXES,
      indexBytes: EXPECTED_MAX_INDEX_BYTES,
    },
  }),
  driver: (plan, observe) => {
    observe("summary", runMetric(plan));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "Analytics Engine data point and writeRequestMetric match specification",
      expected,
    }),
});
