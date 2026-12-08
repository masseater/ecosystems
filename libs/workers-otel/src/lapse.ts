import { Config, Effect } from "effect";
import type { Plugin } from "vite-plus";

import { configOf } from "#/lapse-config.ts";

export { OTEL_ENV, withOtelEnv } from "#/lapse-config.ts";

/** @hime5 workers-otel.lapse.endpoint Optional OTLP collector address read from the environment, which turns trace export on for test runs. */
const endpoint = Config.option(Config.String("OTEL_EXPORTER_OTLP_ENDPOINT"));

export const lapse = (): Plugin => ({
  name: "lapse",
  config: () => Effect.runPromise(endpoint.pipe(Effect.map(configOf), Effect.orDie)),
});
