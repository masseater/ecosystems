import { context, logs, metrics, propagation, trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { clearTelemetry, receivedSpans, waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { Duration, Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, test } from "vite-plus/test";

const shutDownAndUnregister = (sdk: NodeSDK): Effect.Effect<void> =>
  Effect.promise(() => sdk.shutdown()).pipe(
    Effect.andThen(
      Effect.sync(() => {
        trace.disable();
        metrics.disable();
        logs.disable();
        propagation.disable();
        context.disable();
      }),
    ),
  );

/** @hime5 workers-otel.test.vitest-otlp-wait.short-wait-millis */
const SHORT_WAIT_MILLIS = 50;

/** @hime5 workers-otel.test.vitest-otlp-wait.short-wait */
const SHORT_WAIT = Duration.millis(SHORT_WAIT_MILLIS);

test("waiting reports how much arrived when the expected telemetry never comes", () =>
  Effect.gen(function* never() {
    const error = yield* Effect.flip(
      waitForSpans({ where: (span) => span.name === "never", timeout: SHORT_WAIT }),
    );

    expect(error.message).toBe("Expected 1 spans within 50ms, received 0 matching of 0.");
  }).pipe(Effect.runPromise));

test("waiting keeps real time while the test clock stands still", () =>
  Effect.gen(function* standingClock() {
    const error = yield* Effect.flip(
      waitForSpans({ where: (span) => span.name === "never", timeout: SHORT_WAIT }),
    );

    expect(error.message).toBe("Expected 1 spans within 50ms, received 0 matching of 0.");
  }).pipe(Effect.provide(TestClock.layer()), Effect.runPromise));

test("clearing drops what was received so far", () =>
  Effect.gen(function* clearing() {
    const sdk = new NodeSDK();
    sdk.start();
    trace.getTracer("wait").startSpan("before clear").end();
    yield* shutDownAndUnregister(sdk);
    yield* waitForSpans();

    yield* clearTelemetry;

    const remaining = yield* receivedSpans;

    expect(remaining).toStrictEqual([]);
  }).pipe(Effect.runPromise));
