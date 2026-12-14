import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import {
  Array as Arr,
  Cause,
  Effect,
  Logger,
  Option,
  References,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { LogLevel } from "effect";

import { withException } from "./index.ts";

/** @hime5 workers-otel.test.exception.authority */
const AUTHORITY = "masseater/masseater.dev#2385 4 Worker 側の失敗を必ず残す";

/** @hime5 workers-otel.test.exception.inner-cause */
const INNER_CAUSE = "[cause]: Error: inner";

const taggedError = Schema.TaggedError;

class Broken extends taggedError<Broken, { readonly brand: unique symbol }>()("Broken", {
  reason: Schema.String,
}) {}

/** @hime5 workers-otel.test.exception.cause-kind */
type CauseKind = "empty" | "fail" | "die-with-cause";

/** @hime5 workers-otel.test.exception.plan */
interface Plan {
  readonly level: LogLevel.Severity;
  readonly cause: CauseKind;
}

/** @hime5 workers-otel.test.exception.summary */
interface Summary {
  readonly type: string;
  readonly message: string;
  readonly keepsInnerCause: boolean;
}

/** @hime5 workers-otel.test.exception.levels */
const LEVELS: readonly LogLevel.Severity[] = ["Debug", "Info", "Warn", "Error", "Fatal"];

/** @hime5 workers-otel.test.exception.cause-kinds */
const CAUSE_KINDS: readonly CauseKind[] = ["empty", "fail", "die-with-cause"];

/** @hime5 workers-otel.test.exception.plans */
const PLANS: readonly Plan[] = pipe(
  LEVELS,
  Arr.flatMap((level) =>
    pipe(
      CAUSE_KINDS,
      Arr.map((cause) => ({ level, cause })),
    ),
  ),
);

/** @hime5 workers-otel.test.exception.causes */
const CAUSES: Readonly<Record<CauseKind, () => Cause.Cause<unknown>>> = {
  empty: () => Cause.empty,
  fail: () => Cause.fail(Broken.make({ reason: "declared" })),
  "die-with-cause": () => Cause.die(new Error("outer", { cause: new Error("inner") })),
};

/** @hime5 workers-otel.test.exception.fields-of */
const FIELDS_OF: Readonly<Record<CauseKind, Summary>> = {
  empty: { type: "none", message: "none", keepsInnerCause: false },
  fail: { type: "Broken", message: "", keepsInnerCause: false },
  "die-with-cause": { type: "Error", message: "outer", keepsInnerCause: true },
};

/** @hime5 workers-otel.test.exception.warned */
const WARNED: ReadonlySet<LogLevel.Severity> = new Set(["Warn", "Error", "Fatal"]);

const textAt = (annotations: Readonly<Record<string, unknown>>, key: string): string =>
  pipe(
    Option.fromUndefinedOr(annotations[key]),
    Option.filter((value) => typeof value === "string"),
    Option.map(String),
    Option.getOrElse(() => "none"),
  );

const summaryOf = (annotations: Readonly<Record<string, unknown>>): Summary => ({
  type: textAt(annotations, "exception.type"),
  message: textAt(annotations, "exception.message"),
  keepsInnerCause: Str.includes(INNER_CAUSE)(textAt(annotations, "exception.stacktrace")),
});

const logged = ({ level, cause }: Plan): Effect.Effect<Summary> => {
  const outputs: Readonly<Record<string, unknown>>[] = [];
  const capturing = Logger.make((options) => {
    outputs.push(withException(Logger.formatStructured).log(options).annotations);
  });
  const summary = Effect.sync(() =>
    pipe(Arr.head(outputs), Option.match({ onNone: () => FIELDS_OF.empty, onSome: summaryOf })),
  );
  return Effect.logWithLevel(level)("message", CAUSES[cause]()).pipe(
    Effect.provideService(References.CurrentLoggers, new Set([capturing])),
    Effect.andThen(summary),
  );
};

const observedAt = (observations: readonly Observation[]): unknown =>
  pipe(
    observations,
    Arr.findFirst((entry) => entry.checkpoint === "summary"),
    Option.map(({ value }) => value),
    Option.getOrNull,
  );

const check = (observed: unknown, expected: Summary): Verdict =>
  differs(
    "summary",
    "a Warn or higher log with a cause carries the type, message and whole stack of its first error",
    observed,
    expected,
  ) ?? pass;

oracleProperty({
  id: "workers-otel.exception.with-exception",
  owns: [
    "src/exception/exception.ts#withException",
    "src/exception/exception.ts#exceptionFieldsOf",
  ],
  law: {
    statement:
      "withException adds exception.type, exception.message and exception.stacktrace to the annotations of a log at Warn or higher whose cause is not empty, taking the type and message from its first error and keeping the stacks of nested causes; other logs are unchanged.",
    authority: AUTHORITY,
    limits: "Logger.formatStructured as the wrapped logger, one log per plan.",
  },
  histories: { enumerated: PLANS },
  model: ({ level, cause }): Summary => {
    if (WARNED.has(level)) {
      return FIELDS_OF[cause];
    }
    return FIELDS_OF.empty;
  },
  driver: (plan, observe) =>
    logged(plan).pipe(
      Effect.flatMap((summary) =>
        Effect.sync(() => {
          observe("summary", summary);
        }),
      ),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) => check(observedAt(observations), expected),
});
