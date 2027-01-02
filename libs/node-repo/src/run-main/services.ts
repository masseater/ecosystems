import { ConfigProvider, Layer } from "effect";
import type { Config } from "effect";
import { FetchHttpClient } from "effect/http";
import type { HttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import type { OtlpExporter } from "effect/observability";

import { nodeServicesLayer } from "./node-services.ts";
import type { NodeServices } from "./node-services.ts";

/**
 * @hime5 node-repo.run-main.services.platform
 * @internal
 */
export type Platform = NodeServices | HttpClient.HttpClient;

/** @hime5 node-repo.run-main.services.platform-layer */
const platform = Layer.mergeAll(nodeServicesLayer, FetchHttpClient.layer);

/** @hime5 node-repo.run-main.services.unbounded */
const UNBOUNDED = String(Number.MAX_SAFE_INTEGER);

/** @hime5 node-repo.run-main.services.queue-defaults */
const queueDefaults = ConfigProvider.layerAdd(
  ConfigProvider.fromEnv({
    env: { OTEL_BSP_MAX_QUEUE_SIZE: UNBOUNDED, OTEL_BLRP_MAX_QUEUE_SIZE: UNBOUNDED },
  }),
);

const tracingOf = (serviceName: string): Layer.Layer<OtlpExporter.Flusher, Config.ConfigError> =>
  Otlp.layerFromConfig({ resource: { serviceName } }).pipe(
    Layer.provide(OtlpSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(queueDefaults),
  );

/** @internal */
export const servicesOf = (
  serviceName: string,
): Layer.Layer<Platform | OtlpExporter.Flusher, Config.ConfigError> =>
  Layer.mergeAll(tracingOf(serviceName), platform);
