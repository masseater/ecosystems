import { Effect, MutableRef, Option, Schema } from "effect";

import type { Receiver } from "#/receive-otlp/index.ts";

const taggedError = Schema.TaggedError;

export class ReceiverNotRunning extends taggedError<
  ReceiverNotRunning,
  { readonly brand: unique symbol }
>()("ReceiverNotRunning", { message: Schema.String }) {}

/** @hime5 workers-otel.vitest-otlp-current-receiver.current Receiver the otlp() Vitest plugin started, shared with tests in the same process. */
const current = MutableRef.make(Option.none<Receiver>());

export const setReceiver = (receiver: Option.Option<Receiver>): void => {
  MutableRef.set(current, receiver);
};

const notRunning = (): ReceiverNotRunning =>
  ReceiverNotRunning.make({
    message:
      "The OTLP receiver is not running. Add otlp() from @r_masseater/workers-otel/vitest-otlp to the Vitest plugins.",
  });

/** @hime5 workers-otel.vitest-otlp-current-receiver.current-receiver Running OTLP receiver, failing with a hint when the Vitest plugin was not added. */
export const currentReceiver: Effect.Effect<Receiver, ReceiverNotRunning> = Effect.suspend(() =>
  current.pipe(MutableRef.get, Effect.fromOption),
).pipe(Effect.mapError(notRunning));
