import { context, logs, metrics, propagation, trace } from "@opentelemetry/api";
import type { NodeSDK } from "@opentelemetry/sdk-node";
import { Effect } from "effect";

/** Flushes a NodeSDK and removes its global providers so the next test can register its own. */
export const shutDownAndUnregister = (sdk: NodeSDK): Effect.Effect<void> =>
  Effect.promise(() => sdk.shutdown()).pipe(
    Effect.andThen(
      Effect.sync(() => {
        trace.disable();
        metrics.disable();
        logs.disable();
        propagation.disable();
        context.disable();
      }),
    ),
  );
