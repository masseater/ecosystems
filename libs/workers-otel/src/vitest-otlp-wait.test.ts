import { trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { Duration, Effect } from "effect";
import { expect, test } from "vite-plus/test";

import { shutDownAndUnregister } from "./node-sdk.test.support.ts";
import { clearTelemetry, receivedSpans, waitForSpans } from "./vitest-otlp.ts";

/**
 * Milliseconds the timeout case waits for spans that never arrive, kept short so the test finishes
 * quickly.
 * @hime5 workers-otel.test.vitest-otlp-wait.short-wait-millis
 */
const SHORT_WAIT_MILLIS = 50;

/**
 * Timeout after which waiting for missing spans must fail with a count of what arrived.
 * @hime5 workers-otel.test.vitest-otlp-wait.short-wait
 */
const SHORT_WAIT = Duration.millis(SHORT_WAIT_MILLIS);

test("waiting reports how much arrived when the expected telemetry never comes", () =>
  Effect.gen(function* never() {
    const error = yield* Effect.flip(
      waitForSpans({ where: (span) => span.name === "never", timeout: SHORT_WAIT }),
    );

    expect(error.message).toBe("Expected 1 spans within 50ms, received 0 matching of 0.");
  }).pipe(Effect.runPromise));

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
