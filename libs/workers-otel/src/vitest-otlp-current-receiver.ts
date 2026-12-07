import { Effect, MutableRef, Option, Schema } from "effect";

import type { Receiver } from "#/receive-otlp/index.ts";

/** Alias of the schema tagged error base, used to declare the receiver's error class. */
const taggedError = Schema.TaggedError;

export class ReceiverNotRunning extends taggedError<
  ReceiverNotRunning,
  { readonly brand: unique symbol }
>()("ReceiverNotRunning", { message: Schema.String }) {}

/**
 * Receiver the otlp() Vitest plugin started, shared with tests in the same process.
 * @hime5 workers-otel.vitest-otlp-current-receiver.current
 */
const current = MutableRef.make(Option.none<Receiver>());

/** Records the running receiver, or that none runs, when the plugin starts or stops. */
export const setReceiver = (receiver: Option.Option<Receiver>): void => {
  MutableRef.set(current, receiver);
};

/** Error that tells the test author to add the otlp() plugin to Vitest. */
const notRunning = (): ReceiverNotRunning =>
  ReceiverNotRunning.make({
    message:
      "The OTLP receiver is not running. Add otlp() from @r_masseater/workers-otel/vitest-otlp to the Vitest plugins.",
  });

/**
 * Running OTLP receiver, failing with a hint when the Vitest plugin was not added.
 * @hime5 workers-otel.vitest-otlp-current-receiver.current-receiver
 */
export const currentReceiver: Effect.Effect<Receiver, ReceiverNotRunning> = Effect.suspend(() =>
  current.pipe(MutableRef.get, Effect.fromOption),
).pipe(Effect.mapError(notRunning));
