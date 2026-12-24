import { browserMetrics } from "@r_masseater/workers-otel/workers-tracing/browser-metrics";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Match, Option, Schema, pipe } from "effect";
import { constantFrom, record } from "fast-check";
import { vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.service */
const SERVICE = "todo-web";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.url */
const URL_PATH = "https://app.example/_otlp/v1/metrics";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.origin */
const ORIGIN = "https://app.example";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.many */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.accepted */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.rejected */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.too-large */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.authority */
const AUTHORITY =
  "libs/workers-otel/src/workers-tracing-browser-metrics.ts and masseater/masseater.dev#2281 Section 4";

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.case-kind */
type MetricCaseKind =
  | "valid"
  | "unchanged"
  | "back-to-zero"
  | "other-service"
  | "invalid-json"
  | "too-many";

/** @hime5 workers-otel.test.workers-tracing-browser-metrics.case-arb */
const caseArb = record({
  kind: constantFrom<MetricCaseKind>(
    "valid",
    "unchanged",
    "back-to-zero",
    "other-service",
    "invalid-json",
    "too-many",
  ),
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

const makeMetricsBody = (
  serviceName: string,
  values: readonly string[],
  isMonotonic = true,
): string => {
  const dataPoints = pipe(
    values,
    Arr.map((asInt, index) => ({
      timeUnixNano: String(index + ONE),
      asInt,
    })),
  );
  return pipe(
    encodeJsonText({
      resourceMetrics: [
        {
          resource: {
            attributes: [{ key: "service.name", value: { stringValue: serviceName } }],
          },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: "todo.added",
                  sum: {
                    isMonotonic,
                    aggregationTemporality: 1,
                    dataPoints,
                  },
                },
              ],
            },
          ],
        },
      ],
    }),
    Option.getOrElse(() => "{}"),
  );
};

const expectedStatus = (kind: MetricCaseKind): number =>
  Match.value(kind).pipe(
    Match.when("invalid-json", () => REJECTED),
    Match.when("too-many", () => TOO_LARGE),
    Match.orElse(() => ACCEPTED),
  );

const expectedLoggedCount = (kind: string): number => {
  if (kind === "valid" || kind === "back-to-zero") {
    return ONE;
  }
  return ZERO;
};

oracleProperty({
  id: "workers-otel.workers-tracing-browser-metrics.handler",
  owns: ["src/workers-tracing-browser-metrics.ts#browserMetrics"],
  law: {
    statement:
      "browserMetrics returns 202 and logs the data points of the configured service except the zeros of a counter that only grows, drops foreign data points, returns 400 on invalid OTLP JSON, and 413 when exceeding 256 points.",
    authority: AUTHORITY,
    limits: "OTLP JSON metric ingestion over Fetch Request/Response.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ kind }) => ({
    status: expectedStatus(kind),
    loggedCount: expectedLoggedCount(kind),
  }),
  driver: ({ kind }, observe) =>
    Effect.gen(function* runMetrics() {
      const infoSpy = vi.spyOn(console, "info").mockReturnValue();
      return yield* Effect.ensuring(
        Effect.gen(function* execute() {
          const handle = browserMetrics({ service: SERVICE });
          const body = Match.value(kind).pipe(
            Match.when("invalid-json", () => "{}"),
            Match.when("too-many", () =>
              makeMetricsBody(
                SERVICE,
                Arr.makeBy(MANY, () => "1"),
              ),
            ),
            Match.when("other-service", () => makeMetricsBody("someone-else", ["1"])),
            Match.when("unchanged", () => makeMetricsBody(SERVICE, ["0"])),
            Match.when("back-to-zero", () => makeMetricsBody(SERVICE, ["0"], false)),
            Match.when("valid", () => makeMetricsBody(SERVICE, ["0", "3"])),
            Match.exhaustive,
          );
          const response = yield* Effect.promise(() =>
            handle(
              new Request(URL_PATH, {
                method: "POST",
                headers: { origin: ORIGIN, "content-type": "application/json" },
                body,
              }),
            ),
          );
          observe("summary", {
            status: response.status,
            loggedCount: infoSpy.mock.calls.length,
          });
        }),
        Effect.sync(() => {
          infoSpy.mockRestore();
        }),
      );
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "browserMetrics enforces filtering and limits",
      expected,
    }),
});
