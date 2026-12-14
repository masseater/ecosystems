import { browserLogs } from "@r_masseater/workers-otel/workers-tracing/browser-logs";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Match, Option, Schema, pipe } from "effect";
import { constantFrom, record } from "fast-check";
import { vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-browser-logs.service */
const SERVICE = "todo-web";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.url */
const URL_PATH = "https://app.example/_otlp/v1/logs";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.origin */
const ORIGIN = "https://app.example";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.many */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.accepted */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.rejected */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.forbidden */
const FORBIDDEN = 403;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.too-large */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-logs.authority */
const AUTHORITY =
  "libs/workers-otel/src/workers-tracing-browser-logs.ts and masseater/masseater.dev#2281 Section 4";

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.workers-tracing-browser-logs.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-browser-logs.case-kind */
type LogCaseKind = "valid" | "other-service" | "invalid-json" | "too-many" | "other-origin";

/** @hime5 workers-otel.test.workers-tracing-browser-logs.case-arb */
const caseArb = record({
  kind: constantFrom<LogCaseKind>(
    "valid",
    "other-service",
    "invalid-json",
    "too-many",
    "other-origin",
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

/** @hime5 workers-otel.test.workers-tracing-browser-logs.error-severity */
const ERROR_SEVERITY = 17;

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const makeLogsBody = (serviceName: string, count: number): string =>
  pipe(
    encodeJsonText({
      resourceLogs: [
        {
          resource: {
            attributes: [{ key: "service.name", value: { stringValue: serviceName } }],
          },
          scopeLogs: [
            {
              logRecords: Arr.makeBy(count, (index) => ({
                severityNumber: ERROR_SEVERITY,
                body: { stringValue: `msg-${index}` },
              })),
            },
          ],
        },
      ],
    }),
    Option.getOrElse(() => "{}"),
  );

const expectedStatus = (kind: LogCaseKind): number =>
  Match.value(kind).pipe(
    Match.when("invalid-json", () => REJECTED),
    Match.when("too-many", () => TOO_LARGE),
    Match.when("other-origin", () => FORBIDDEN),
    Match.orElse(() => ACCEPTED),
  );

const expectedLoggedCount = (kind: string): number => {
  if (kind === "valid") {
    return ONE;
  }
  return ZERO;
};

oracleProperty({
  id: "workers-otel.workers-tracing-browser-logs.handler",
  owns: ["src/workers-tracing-browser-logs.ts#browserLogs"],
  law: {
    statement:
      "browserLogs returns 202 and logs matching service records at Info whatever their severity, so that Workers Issues does not take browser errors for Worker errors, drops foreign service records with 202 and 0 logs, returns 400 on invalid OTLP JSON, 413 when exceeding 256 logs, and 403 on cross-origin requests.",
    authority: AUTHORITY,
    limits: "OTLP JSON log ingestion over Fetch Request/Response.",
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
    Effect.gen(function* runLogs() {
      const infoSpy = vi.spyOn(console, "info").mockReturnValue();
      return yield* Effect.ensuring(
        Effect.gen(function* execute() {
          const handle = browserLogs({ service: SERVICE });
          const body = Match.value(kind).pipe(
            Match.when("invalid-json", () => "{}"),
            Match.when("too-many", () => makeLogsBody(SERVICE, MANY)),
            Match.when("other-service", () => makeLogsBody("other-app", ONE)),
            Match.orElse(() => makeLogsBody(SERVICE, ONE)),
          );
          const origin = Match.value(kind).pipe(
            Match.when("other-origin", () => "https://evil.example"),
            Match.orElse(() => ORIGIN),
          );
          const response = yield* Effect.promise(() =>
            handle(
              new Request(URL_PATH, {
                method: "POST",
                headers: { origin, "content-type": "application/json" },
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
      law: "browserLogs enforces service, origin, and size rules",
      expected,
    }),
});
