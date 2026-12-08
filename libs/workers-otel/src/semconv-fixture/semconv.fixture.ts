import { waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import { test } from "vite-plus/test";

/**
 * Name of the one span the fixture exports, by which it is found in the received spans.
 * @hime5 workers-otel.test.semconv-fixture.span-name
 */
const SPAN_NAME = "work";

/**
 * Response status put on the span, as a number when conforming and as text when violating the
 * semantic conventions.
 * @hime5 workers-otel.test.semconv-fixture.http-ok
 */
const HTTP_OK = 200;

/**
 * OTLP exporter configured from the environment that sends the fixture's spans as JSON over fetch.
 * @hime5 workers-otel.test.semconv-fixture.telemetry
 */
const telemetry = Otlp.layerFromConfig({ resource: { serviceName: "semconv-fixture" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
);

/**
 * Exports one span with the given attributes and waits until the collector receives it, so the
 * semconv check can judge them.
 */
const expectSpanExported = (attributes: Readonly<Record<string, unknown>>): Promise<void> =>
  Effect.gen(function* spanExport() {
    const runtime = ManagedRuntime.make(telemetry);
    const context = yield* runtime.contextEffect;
    yield* Effect.provideContext(Effect.withSpan(Effect.void, SPAN_NAME, { attributes }), context);
    yield* runtime.disposeEffect;
    yield* waitForSpans({ where: (span) => span.name === SPAN_NAME });
  }).pipe(Effect.runPromise);

test("conforming", () => expectSpanExported({ "http.response.status_code": HTTP_OK }));

test("violating", () => expectSpanExported({ "http.response.status_code": String(HTTP_OK) }));
