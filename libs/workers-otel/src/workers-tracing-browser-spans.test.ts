import { browserSpans } from "@r_masseater/workers-otel/workers-tracing/browser-spans";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Match, Option, Schema, String as Str, pipe } from "effect";
import { constantFrom, record } from "fast-check";
import { vi } from "vite-plus/test";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.two */
const TWO = 2;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-browser-spans.service */
const SERVICE = "mosaic-web";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.url */
const URL_PATH = "https://app.example/otlp/v1/traces";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.origin */
const ORIGIN = "https://app.example";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.many */
const MANY = 300;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.accepted */
const ACCEPTED = 202;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.rejected */
const REJECTED = 400;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.forbidden */
const FORBIDDEN = 403;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.not-allowed */
const NOT_ALLOWED = 405;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.too-large */
const TOO_LARGE = 413;

/** @hime5 workers-otel.test.workers-tracing-browser-spans.authority */
const AUTHORITY =
  "libs/workers-otel/src/workers-tracing-browser-spans.ts and masseater/masseater.dev#2281 Section 4";

const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** @hime5 workers-otel.test.workers-tracing-browser-spans.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-browser-spans.case-kind */
type CaseKind =
  | "valid"
  | "other-service"
  | "invalid-json"
  | "too-many"
  | "wrong-method"
  | "other-origin"
  | "no-origin";

/** @hime5 workers-otel.test.workers-tracing-browser-spans.case-arb */
const caseArb = record({
  kind: constantFrom<CaseKind>(
    "valid",
    "other-service",
    "invalid-json",
    "too-many",
    "wrong-method",
    "other-origin",
    "no-origin",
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

const makeSpansBody = (serviceName: string, count: number): string =>
  pipe(
    encodeJsonText({
      resourceSpans: [
        {
          resource: {
            attributes: [{ key: "service.name", value: { stringValue: serviceName } }],
          },
          scopeSpans: [
            {
              spans: Arr.makeBy(count, (index) => ({
                traceId: "0af7651916cd43dd8448eb211c80319c",
                spanId: `00000000000000${Str.padStart(TWO, "0")(String(index))}`,
                name: `span-${index}`,
                startTimeUnixNano: "1000",
                endTimeUnixNano: "2000",
              })),
            },
          ],
        },
      ],
    }),
    Option.getOrElse(() => "{}"),
  );

const expectedStatus = (kind: CaseKind): number =>
  Match.value(kind).pipe(
    Match.when("wrong-method", () => NOT_ALLOWED),
    Match.when("other-origin", () => FORBIDDEN),
    Match.when("no-origin", () => FORBIDDEN),
    Match.when("invalid-json", () => REJECTED),
    Match.when("too-many", () => TOO_LARGE),
    Match.orElse(() => ACCEPTED),
  );

const expectedLoggedCount = (kind: CaseKind): number => {
  if (kind === "valid") {
    return ONE;
  }
  return ZERO;
};

const methodFor = (kind: CaseKind): string => {
  if (kind === "wrong-method") {
    return "GET";
  }
  return "POST";
};

const originFor = (kind: CaseKind): Option.Option<string> => {
  if (kind === "no-origin") {
    return Option.none();
  }
  if (kind === "other-origin") {
    return Option.some("https://evil.example");
  }
  return Option.some(ORIGIN);
};

oracleProperty({
  id: "workers-otel.workers-tracing-browser-spans.handler",
  owns: ["src/workers-tracing-browser-spans.ts#browserSpans"],
  law: {
    statement:
      "browserSpans returns 202 and logs matching spans, drops foreign service spans, rejects non-POST with 405, cross-origin or missing Origin with 403, invalid JSON with 400, and >256 spans with 413.",
    authority: AUTHORITY,
    limits: "OTLP JSON span ingestion over Fetch Request/Response.",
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
    Effect.gen(function* runSpans() {
      const infoSpy = vi.spyOn(console, "info").mockReturnValue();
      return yield* Effect.ensuring(
        Effect.gen(function* execute() {
          const handle = browserSpans({ service: SERVICE });
          const headers: Record<string, string> = {
            "content-type": "application/json",
            ...pipe(
              originFor(kind),
              Option.match({ onNone: () => ({}), onSome: (origin) => ({ origin }) }),
            ),
          };
          const bodyOption: Option.Option<string> = Match.value(kind).pipe(
            Match.when("wrong-method", () => Option.none()),
            Match.when("invalid-json", () => Option.some("{}")),
            Match.when("too-many", () => Option.some(makeSpansBody(SERVICE, MANY))),
            Match.when("other-service", () => Option.some(makeSpansBody("other-app", ONE))),
            Match.orElse(() => Option.some(makeSpansBody(SERVICE, ONE))),
          );
          const bodyPart = Option.match(bodyOption, {
            onNone: () => ({}),
            onSome: (body) => ({ body }),
          });
          const request = new Request(URL_PATH, {
            method: methodFor(kind),
            headers,
            ...bodyPart,
          });
          const response = yield* Effect.promise(() => handle(request));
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
      law: "browserSpans enforces method, origin, service, and size limits",
      expected,
    }),
});
