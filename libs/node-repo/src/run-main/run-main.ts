import { runMain as nodeRuntimeRunMain } from "@effect/platform-node/NodeRuntime";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import type { NodeServices } from "@effect/platform-node/NodeServices";
import { Console, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import type { HttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";

import { flushUsage } from "#/usage-meter.ts";

import { reportOf } from "./report.ts";

/**
 * Services every entry point gets: the Node services and an HTTP client.
 * @internal
 */
export type Platform = NodeServices | HttpClient.HttpClient;

/**
 * Runs an Effect program as the main of a process.
 * @internal
 */
export type Run<Provided> = <Success, Failure>(
  program: Effect.Effect<Success, Failure, Platform | Provided>,
) => void;

/**
 * Provides the Node services and an HTTP client to an entry point.
 * @hime5 node-repo.run-main.platform
 */
const platform = Layer.mergeAll(nodeServices, FetchHttpClient.layer);

/**
 * Runs a program as a process main with tracing exported under a service name and extra services
 * provided.
 */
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
    nodeRuntimeRunMain(
      Layer.mergeAll(tracing, provided).pipe(
        Layer.build,
        Effect.flatMap((context) => Effect.provideContext(program, context)),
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

/** Runs a program as a process main with tracing exported under a service name. */
const runWithTracing = (serviceName: string): Run<never> =>
  runWithTracingAnd({ serviceName, services: Layer.empty });

/**
 * Runs a program as a process main with tracing and extra services.
 * @internal
 */
export const runMainWith = runWithTracingAnd;

/**
 * Runs a program as a process main with tracing.
 * @internal
 */
export const runMain = runWithTracing;
