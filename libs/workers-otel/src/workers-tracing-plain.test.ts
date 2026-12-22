import { run, runner } from "@r_masseater/workers-otel/workers-tracing/effect";
import { tracedElysia } from "@r_masseater/workers-otel/workers-tracing/elysia";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { notFound, redirect } from "@tanstack/router-core";
import { Context, Effect, Layer, Match } from "effect";
import { constantFrom, record, string } from "fast-check";
import { vi } from "vite-plus/test";

class Greeting extends Context.Service<Greeting, string>()(
  "@r_masseater/workers-otel/workers-tracing-plain.test/Greeting",
) {}

/** @hime5 workers-otel.test.workers-tracing-plain.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.workers-tracing-plain.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.workers-tracing-plain.one */
const ONE = 1;

/** @hime5 workers-otel.test.workers-tracing-plain.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.workers-tracing-plain.authority */
const AUTHORITY =
  "libs/workers-otel/src/workers-tracing-effect-tracing-plain.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.workers-tracing-plain.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.workers-tracing-plain.failure-kind */
type FailureKind = "redirect" | "notFound" | "error";

/** @hime5 workers-otel.test.workers-tracing-plain.case-arb */
const caseArb = record({
  greeting: string({ minLength: 1, maxLength: 16 }),
  failureKind: constantFrom<FailureKind>("redirect", "notFound", "error"),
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

const expectedLoggedErrors = (failureKind: FailureKind): number => {
  if (failureKind === "error") {
    return ONE;
  }
  return ZERO;
};

const runFailure = (failureKind: FailureKind): Promise<unknown> =>
  Match.value(failureKind).pipe(
    Match.when("redirect", () => run(Effect.die(redirect({ to: "/login" })))),
    Match.when("notFound", () => run(Effect.fail(notFound()))),
    Match.when("error", () => run(Effect.die(new TypeError("kaput")))),
    Match.exhaustive,
  );

oracleProperty({
  id: "workers-otel.workers-tracing-plain.node-pass-through",
  owns: [
    "src/workers-tracing-effect-tracing-plain.ts#run",
    "src/workers-tracing-effect-tracing-plain.ts#runner",
    "src/workers-tracing-elysia-plain.ts#tracedElysia",
  ],
  law: {
    statement:
      "In Node.js, run/runner execute Effects with provided Layers, Elysia handles routes directly, and run logs errors on real failures while staying silent on redirect and notFound control flow.",
    authority: AUTHORITY,
    limits: "Plain Node.js runtime condition without cloudflare:workers.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ greeting, failureKind }) => ({
    runValue: greeting,
    runnerValue: greeting,
    elysiaText: greeting,
    loggedErrors: expectedLoggedErrors(failureKind),
  }),
  driver: ({ greeting, failureKind }, observe) =>
    Effect.gen(function* runPlain() {
      const logSpy = vi.spyOn(console, "log").mockReturnValue();
      return yield* Effect.ensuring(
        Effect.gen(function* execute() {
          const runWithGreeting = runner(Layer.succeed(Greeting, greeting));
          const [runValue, runnerValue] = yield* Effect.promise(() =>
            Promise.all([
              run(Effect.succeed(greeting)),
              Greeting.pipe(Effect.service, runWithGreeting),
            ]),
          );
          const app = tracedElysia().get("/hi", () => greeting);
          const response = yield* Effect.promise(() =>
            app.handle(new Request("http://localhost/hi")),
          );
          const elysiaText = yield* Effect.promise(() => response.text());
          yield* Effect.tryPromise({
            try: () => runFailure(failureKind),
            catch: () => "failed",
          }).pipe(Effect.ignore);
          observe("summary", {
            runValue,
            runnerValue,
            elysiaText,
            loggedErrors: logSpy.mock.calls.length,
          });
        }),
        Effect.sync(() => {
          logSpy.mockRestore();
        }),
      );
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "plain entries satisfy Node.js pass-through laws",
      expected,
    }),
});
