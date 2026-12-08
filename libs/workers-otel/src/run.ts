import { Effect, Layer, ManagedRuntime, Option, pipe } from "effect";

import { failures } from "./failure.ts";

/**
 * Runs an effect that needs the given services and resolves with its result for a Worker handler.
 */
export type Run<Services> = <Success, Failure>(
  effect: Effect.Effect<Success, Failure, Services>,
) => Promise<Success>;

/** Builds a run function from a layer of the services handlers need. */
export type Runner = <Services, LayerError>(
  services: Layer.Layer<Services, LayerError>,
) => Run<Services>;

/**
 * Makes a runner that keeps one managed runtime with the services and tracing, and logs a request's
 * failures before rejecting.
 */
export const runnerWith =
  (tracing: Layer.Layer<never>): Runner =>
  (services) => {
    const runtime = ManagedRuntime.make(Layer.mergeAll(services, tracing));
    return (effect) =>
      runtime.runPromise(
        effect.pipe(
          Effect.tapCause((cause) =>
            pipe(
              failures(cause),
              Option.match({
                onNone: () => Effect.void,
                onSome: (failed) => Effect.logError("request failed", failed),
              }),
            ),
          ),
        ),
      );
  };
