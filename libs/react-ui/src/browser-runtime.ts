import { Duration, Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";

import { portfolio, tracesUrl } from "#/portfolio.ts";

/** @hime5 react-ui.browser-runtime.export-interval How often the browser flushes buffered spans to the trace collector. */
const EXPORT_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/** @hime5 react-ui.browser-runtime.max-batch Most spans the browser sends in one export request. */
const MAX_BATCH = 64;

/** @hime5 react-ui.browser-runtime.keep-alive Makes trace export requests keepalive so spans still reach the collector when the page unloads. */
const keepAlive = Layer.succeed(FetchHttpClient.RequestInit, { keepalive: true });

/** @hime5 react-ui.browser-runtime.tracer OTLP trace exporter pointed at the site's own trace route, built when the page loads so it reads the current URL. */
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

/** @hime5 react-ui.browser-runtime.browser-telemetry Trace exporter wired to JSON serialization and the fetch client so it can run in a browser. */
const browserTelemetry = tracer.pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(keepAlive),
);

/** @hime5 react-ui.browser-runtime.runtime Shared runtime that browser code runs effects on so their spans are exported to the site. */
export const browserRuntime = ManagedRuntime.make(browserTelemetry);
