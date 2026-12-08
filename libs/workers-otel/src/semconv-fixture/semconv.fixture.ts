import { waitForSpans } from "@r_masseater/workers-otel/vitest-otlp";
import { Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import { test } from "vite-plus/test";

/** @hime5 workers-otel.test.semconv-fixture.span-name Name of the one span the fixture exports, by which it is found in the received spans. */
const SPAN_NAME = "work";

/** @hime5 workers-otel.test.semconv-fixture.http-ok Response status put on the span, as a number when conforming and as text when violating the semantic conventions. */
const HTTP_OK = 200;

/** @hime5 workers-otel.test.semconv-fixture.telemetry OTLP exporter configured from the environment that sends the fixture's spans as JSON over fetch. */
const telemetry = Otlp.layerFromConfig({ resource: { serviceName: "semconv-fixture" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
);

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
