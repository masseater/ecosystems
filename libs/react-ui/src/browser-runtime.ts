import { Duration, Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";

import { portfolio, tracesUrl } from "#/portfolio.ts";

/** @hime5 react-ui.browser-runtime.export-interval */
const EXPORT_INTERVAL = Duration.fromInputUnsafe("2 seconds");

/** @hime5 react-ui.browser-runtime.max-batch */
const MAX_BATCH = 64;

/** @hime5 react-ui.browser-runtime.keep-alive */
const keepAlive = Layer.succeed(FetchHttpClient.RequestInit, { keepalive: true });

/** @hime5 react-ui.browser-runtime.tracer */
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

/** @hime5 react-ui.browser-runtime.browser-telemetry */
const browserTelemetry = tracer.pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(keepAlive),
);

/** @hime5 react-ui.browser-runtime.runtime */
export const browserRuntime = ManagedRuntime.make(browserTelemetry);
