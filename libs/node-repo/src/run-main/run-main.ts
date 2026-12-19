import { runMain as nodeRuntimeRunMain } from "@effect/platform-node-shared/NodeRuntime";
import { Console, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import type { HttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";

import { nodeServicesLayer as nodeServices } from "#/node-services.ts";
import type { NodeServices } from "#/node-services.ts";
import { profiled } from "#/process-profile/index.ts";
import { withEnvironmentParent } from "#/process-trace/index.ts";
import { flushUsage } from "#/usage-meter.ts";

import { reportOf } from "./report.ts";

/**
 * @hime5 node-repo.run-main.platform-type
 * @internal
 */
export type Platform = NodeServices | HttpClient.HttpClient;

/** @internal */
export type Run<Provided> = <Success, Failure>(
  program: Effect.Effect<Success, Failure, Platform | Provided>,
) => void;

/** @hime5 node-repo.run-main.platform */
const platform = Layer.mergeAll(nodeServices, FetchHttpClient.layer);

const runWithTracingAnd =
  <Provided, LayerFailure>({
    serviceName,
    services,
  }: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>): Run<Provided> =>
  (program) => {
    const tracing = Otlp.layerFromConfig({ resource: { serviceName } }).pipe(
      Layer.provide(OtlpSerialization.layerJson),
      Layer.provide(FetchHttpClient.layer),
    );
    const provided = Layer.provideMerge(services, platform);
    const report = reportOf(serviceName);
    const withProfiling = profiled(serviceName);
    nodeRuntimeRunMain(
      Layer.mergeAll(tracing, provided).pipe(
        Layer.build,
        Effect.flatMap(withProfiling),
        Effect.flatMap((context) =>
          program.pipe(
            Effect.withSpan(serviceName),
            withEnvironmentParent,
            Effect.provideContext(context),
          ),
        ),
        Effect.scoped,
        Effect.ensuring(flushUsage),
        Effect.tapCause((cause) => {
          const lines = report(cause);
          return Effect.forEach(lines, (line) => Console.error(line), {
            concurrency: 1,
            discard: true,
          });
        }),
      ),
      { disableErrorReporting: true },
    );
  };

const runWithTracing = (serviceName: string): Run<never> =>
  runWithTracingAnd({ serviceName, services: Layer.empty });

/** @internal */
export const runMainWith = runWithTracingAnd;

/** @internal */
export const runMain = runWithTracing;
