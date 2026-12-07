import { Duration, Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";

import { portfolio, tracesUrl } from "#/portfolio.ts";

/**
 * How often the browser flushes buffered spans to the trace collector.
 * @hime5 react-ui.browser-runtime.export-interval
 */
const EXPORT_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/**
 * Most spans the browser sends in one export request.
 * @hime5 react-ui.browser-runtime.max-batch
 */
const MAX_BATCH = 64;

/**
 * Makes trace export requests keepalive so spans still reach the collector when the page unloads.
 * @hime5 react-ui.browser-runtime.keep-alive
 */
const keepAlive = Layer.succeed(FetchHttpClient.RequestInit, { keepalive: true });

/**
 * OTLP trace exporter pointed at the site's own trace route, built when the page loads so it reads
 * the current URL.
 * @hime5 react-ui.browser-runtime.tracer
 */
const tracer = Layer.unwrap(
  Effect.sync(() =>
    OtlpTracer.layer({
      url: tracesUrl(globalThis.location.href),
      resource: { serviceName: portfolio.traces.service },
      exportInterval: EXPORT_INTERVAL,
      maxBatchSize: MAX_BATCH,
    }),
  ),
);

/**
 * Trace exporter wired to JSON serialization and the fetch client so it can run in a browser.
 * @hime5 react-ui.browser-runtime.browser-telemetry
 */
const browserTelemetry = tracer.pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(keepAlive),
);

/**
 * Shared runtime that browser code runs effects on so their spans are exported to the site.
 * @hime5 react-ui.browser-runtime.runtime
 */
export const browserRuntime = ManagedRuntime.make(browserTelemetry);
