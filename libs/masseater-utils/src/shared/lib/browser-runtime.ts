import { Duration, Effect, Layer, ManagedRuntime } from "effect";
import { FetchHttpClient } from "effect/http";
import { OtlpSerialization, OtlpTracer } from "effect/observability";

import { portfolio, tracesUrl } from "#/shared/lib/portfolio.ts";

const EXPORT_INTERVAL = Duration.fromInputUnsafe("2 seconds");
const MAX_BATCH = 64;

const keepAlive = Layer.succeed(FetchHttpClient.RequestInit, { keepalive: true });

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

const browserTelemetry = tracer.pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(keepAlive),
);

export const browserRuntime = ManagedRuntime.make(browserTelemetry);
