import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { clearTelemetry, receivedSpans, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import {
  Array as Arr,
  Effect,
  Layer,
  ManagedRuntime,
  Option,
  Predicate,
  Record as Rec,
  pipe,
} from "effect";
import type { Cause } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import { defineConfig, resolveConfig } from "vite-plus";
import type { UserConfig } from "vite-plus";
import { describe, expect, test } from "vite-plus/test";

import { ORDER_ID } from "./skill-tasks.test.fixture.ts";

/** @hime5 workers-otel.test.skill-tasks-telemetry.telemetry */
const telemetry = Otlp.layerFromConfig({ resource: { serviceName: "checkout" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
);

const exported = <Success, Failure>(
  program: Effect.Effect<Success, Failure>,
): Effect.Effect<void> =>
  Effect.gen(function* exportedRun() {
    const runtime = ManagedRuntime.make(telemetry);
    const context = yield* runtime.contextEffect;
    yield* program.pipe(Effect.ignore, Effect.provideContext(context));
    yield* runtime.disposeEffect;
  });

const placeOrder = (attributes: Readonly<Record<string, string>>): Effect.Effect<void> =>
  Effect.logInfo("order placed").pipe(Effect.withSpan("place order", { attributes }));

/** @hime5 workers-otel.test.skill-tasks-telemetry.correct-code */
const correctCode = exported(placeOrder({ "order.id": ORDER_ID }));

/** @hime5 workers-otel.test.skill-tasks-telemetry.broken-code */
const brokenCode = exported(placeOrder({}));

/** @hime5 workers-otel.test.skill-tasks-telemetry.earlier-telemetry */
const earlierTelemetry = exported(Effect.void.pipe(Effect.withSpan("warm cache")));

/** @hime5 workers-otel.test.skill-tasks-telemetry.order-check */
type CheckError = Effect.Error<ReturnType<typeof waitForSpans>> | Cause.NoSuchElementError | string;

/** @hime5 workers-otel.test.skill-tasks-telemetry.order-check-type */
type OrderCheck = (code: Effect.Effect<void>) => Effect.Effect<void, CheckError>;

const expectOrder = (attributes: unknown): Effect.Effect<void, string> =>
  Effect.succeed(attributes).pipe(
    Effect.filterOrFail(
      (found) => Predicate.hasProperty(found, "order.id") && found["order.id"] === ORDER_ID,
      () => "the span does not carry the order id",
    ),
    Effect.asVoid,
  );

/** @hime5 workers-otel.test.skill-tasks-telemetry.waits-for-order */
const waitsForOrder: OrderCheck = (code) =>
  code.pipe(
    Effect.andThen(
      waitForSpans({
        where: (span) => span.name === "place order" && span.attributes["order.id"] === ORDER_ID,
      }),
    ),
    Effect.asVoid,
  );

/** @hime5 workers-otel.test.skill-tasks-telemetry.reads-first-span */
const readsFirstSpan: OrderCheck = (code) =>
  code.pipe(
    Effect.andThen(receivedSpans),
    Effect.map(Arr.head),
    Effect.flatMap(Effect.fromOption),
    Effect.flatMap((span) => expectOrder(span.attributes)),
  );

const passes = (check: OrderCheck, code: Effect.Effect<void>): Effect.Effect<boolean> =>
  clearTelemetry.pipe(
    Effect.andThen(earlierTelemetry),
    Effect.andThen(waitForSpans({ where: (span) => span.name === "warm cache" })),
    Effect.andThen(check(code)),
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );

const gradeCheck = (check: OrderCheck): Effect.Effect<Readonly<Record<string, boolean>>> =>
  Effect.all(
    { onCorrectCode: passes(check, correctCode), onBrokenCode: passes(check, brokenCode) },
    { concurrency: 1 },
  );

describe("skill task: assert-telemetry-in-tests", () => {
  test("a check passes on the instrumented code and fails on the broken one", () =>
    Effect.gen(function* orderTelemetry() {
      const waits = yield* gradeCheck(waitsForOrder);
      const readsFirst = yield* gradeCheck(readsFirstSpan);

      expect({ waits, readsFirst }).toStrictEqual({
        waits: { onCorrectCode: true, onBrokenCode: false },
        readsFirst: { onCorrectCode: false, onBrokenCode: false },
      });
    }).pipe(Effect.runPromise));
});

/** @hime5 workers-otel.test.skill-tasks-telemetry.test-task */
const TEST_TASK = { command: "vp test run", cache: { input: ["src/**"] } };

/** @hime5 workers-otel.test.skill-tasks-telemetry.lapse-configs */
const LAPSE_CONFIGS = {
  start: defineConfig({ run: { tasks: { test: TEST_TASK } } }),
  correct: withOtelEnv(defineConfig({ plugins: [lapse()], run: { tasks: { test: TEST_TASK } } })),
  pluginOnly: defineConfig({ plugins: [lapse()], run: { tasks: { test: TEST_TASK } } }),
  withoutTask: withOtelEnv(defineConfig({ plugins: [lapse()] })),
} as const;

/** @hime5 workers-otel.test.skill-tasks-telemetry.lapse-grade */
interface LapseGrade {
  readonly sendsSpans: boolean;
  readonly testTaskRuns: boolean;
  readonly testTaskSeesOtelEnv: boolean;
}

const sendsSpans = (config: UserConfig): Effect.Effect<boolean> =>
  Effect.promise(() => resolveConfig({ ...config, configFile: false }, "serve")).pipe(
    Effect.map((resolved) =>
      pipe(
        Option.fromNullishOr(resolved.test),
        Option.flatMap(({ experimental }) => Option.fromNullishOr(experimental)),
        Option.flatMap(({ openTelemetry }) => Option.fromNullishOr(openTelemetry)),
        Option.exists(({ enabled }) => enabled),
      ),
    ),
  );

const testTaskOf = (config: UserConfig): Option.Option<unknown> =>
  pipe(
    Option.fromNullishOr(config.run),
    Option.flatMap(({ tasks }) => Option.fromNullishOr(tasks)),
    Option.flatMap((tasks) => Option.fromNullishOr(tasks["test"])),
  );

const untrackedOf = (task: unknown): readonly unknown[] =>
  pipe(
    Option.liftPredicate(task, Predicate.hasProperty("cache")),
    Option.map(({ cache }) => cache),
    Option.filter(Predicate.hasProperty("untrackedEnv")),
    Option.map(({ untrackedEnv }) => untrackedEnv),
    Option.filter((value): value is readonly unknown[] => Arr.isArray(value)),
    Option.getOrElse((): readonly unknown[] => []),
  );

/** @hime5 workers-otel.skill-tasks-telemetry.otel-names */
const OTEL_NAMES = ["OTEL_*"];

const gradeLapse = (config: UserConfig): Effect.Effect<LapseGrade> =>
  sendsSpans(config).pipe(
    Effect.map((sends) => ({
      sendsSpans: sends,
      testTaskRuns: pipe(
        testTaskOf(config),
        Option.exists((task) => Predicate.hasProperty(task, "command")),
      ),
      testTaskSeesOtelEnv: pipe(
        testTaskOf(config),
        Option.exists((task) =>
          pipe(
            OTEL_NAMES,
            Arr.every((name) => Arr.contains(untrackedOf(task), name)),
          ),
        ),
      ),
    })),
  );

describe("skill task: trace-vitest-runs", () => {
  test("Vitest sends its spans when the endpoint reaches the cached test task", () =>
    Effect.gen(function* lapseConfigs() {
      const grades = yield* Effect.forEach(
        Rec.toEntries(LAPSE_CONFIGS),
        ([name, config]) => gradeLapse(config).pipe(Effect.map((grade) => [name, grade] as const)),
        { concurrency: 1 },
      );

      expect(Rec.fromEntries(grades)).toStrictEqual({
        start: { sendsSpans: false, testTaskRuns: true, testTaskSeesOtelEnv: false },
        correct: { sendsSpans: true, testTaskRuns: true, testTaskSeesOtelEnv: true },
        pluginOnly: { sendsSpans: true, testTaskRuns: true, testTaskSeesOtelEnv: false },
        withoutTask: { sendsSpans: true, testTaskRuns: false, testTaskSeesOtelEnv: true },
      });
    }).pipe(Effect.runPromise));
});
