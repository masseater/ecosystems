import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";
import { integer, record, string } from "fast-check";

import { logsInFile, spansInFile } from "./vitest-otlp-collector-files.ts";

/** @hime5 workers-otel.test.vitest-otlp-collector-files.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.vitest-otlp-collector-files.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.vitest-otlp-collector-files.one */
const ONE = 1;

/** @hime5 workers-otel.test.vitest-otlp-collector-files.two */
const TWO = 2;

/** @hime5 workers-otel.test.vitest-otlp-collector-files.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.vitest-otlp-collector-files.trace-id */
const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

/** @hime5 workers-otel.test.vitest-otlp-collector-files.span-id */
const SPAN_ID = "b7ad6b7169203331";

/** @hime5 workers-otel.test.vitest-otlp-collector-files.authority */
const AUTHORITY =
  "libs/workers-otel/src/vitest-otlp-collector-files.ts and masseater/masseater.dev#2281 Section 4";

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.vitest-otlp-collector-files.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.vitest-otlp-collector-files.case-arb */
const caseArb = record({
  ruleId: string({ minLength: 1, maxLength: 16 }),
  durationMs: integer({ min: 1, max: 5000 }),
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

const spanPayload = (ruleId: string): Readonly<Record<string, unknown>> => ({
  resourceSpans: [
    {
      resource: { attributes: [{ key: "service.name", value: { stringValue: "lint" } }] },
      scopeSpans: [
        {
          scope: { name: "rules" },
          spans: [
            {
              traceId: TRACE_ID,
              spanId: SPAN_ID,
              name: "lint.rule",
              kind: 1,
              status: { code: 2 },
              attributes: [{ key: "lint.rule.id", value: { stringValue: ruleId } }],
            },
          ],
        },
      ],
    },
  ],
});

const logPayload = (durationMs: number): Readonly<Record<string, unknown>> => ({
  resourceLogs: [
    {
      resource: { attributes: [{ key: "service.name", value: { stringValue: "lint" } }] },
      scopeLogs: [
        {
          scope: { name: "rules" },
          logRecords: [
            {
              traceId: TRACE_ID,
              spanId: SPAN_ID,
              body: { stringValue: "rule ran" },
              attributes: [{ key: "duration_ms", value: { intValue: String(durationMs) } }],
            },
          ],
        },
      ],
    },
  ],
});

oracleProperty({
  id: "workers-otel.vitest-otlp-collector-files.parse-ndjson",
  owns: [
    "src/vitest-otlp-collector-files.ts#spansInFile",
    "src/vitest-otlp-collector-files.ts#logsInFile",
  ],
  law: {
    statement:
      "spansInFile and logsInFile parse every non-empty NDJSON line written by the OTel collector file exporter and preserve traceId, spanId, and attributes.",
    authority: AUTHORITY,
    limits: "OTLP JSON lines separated by newlines.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ ruleId, durationMs }) => ({
    spanCount: TWO,
    logCount: ONE,
    ruleId,
    durationMs,
  }),
  driver: ({ ruleId, durationMs }, observe) =>
    Effect.gen(function* parseFiles() {
      const spanLine = yield* encodeJson(spanPayload(ruleId));
      const logLine = yield* encodeJson(logPayload(durationMs));
      const spans = yield* spansInFile(`${spanLine}\n${spanLine}\n\n`);
      const logs = yield* logsInFile(`${logLine}\n`);
      const firstSpan = Arr.head(spans);
      const firstLog = Arr.head(logs);
      observe("summary", {
        spanCount: spans.length,
        logCount: logs.length,
        ruleId: pipe(
          firstSpan,
          Option.map((span) => span.attributes["lint.rule.id"]),
          Option.getOrElse(() => ""),
        ),
        durationMs: pipe(
          firstLog,
          Option.map((log) => log.attributes["duration_ms"]),
          Option.getOrElse(() => ZERO),
        ),
      });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "collector NDJSON parser decodes spans and logs accurately",
      expected,
    }),
});
