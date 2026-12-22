import { Effect, Schema, Stdio, Stream } from "effect";

const decodeJson = Schema.decodeEffect(Schema.fromJsonString(Schema.Unknown));

/**
 * @hime5 agent-effect-plugins.hook-io.read-input
 * @internal
 */
export const readInput: Effect.Effect<unknown, Schema.SchemaError, Stdio.Stdio> = Stdio.Stdio.pipe(
  Effect.flatMap((stdio) => stdio.stdin.pipe(Stream.decodeText, Stream.mkString, Effect.orDie)),
  Effect.flatMap(decodeJson),
);

/** @internal */
export const writeAnswer = (text: string): Effect.Effect<void, never, Stdio.Stdio> =>
  Stdio.Stdio.pipe(
    Effect.flatMap((stdio) => Stream.make(text).pipe(Stream.run(stdio.stdout()), Effect.orDie)),
  );
