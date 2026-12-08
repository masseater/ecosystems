import { Effect, Runtime, Schema, Stdio, Stream } from "effect";

/**
 * Exit code that tells Claude Code a hook blocked the action.
 * @hime5 node-repo.hook-io.exit-blocking
 */
const EXIT_BLOCKING = 2;

/** Base for the error that blocks a hook's action. */
const taggedError = Schema.TaggedError;

/** @internal */
export class HookBlocked extends taggedError<HookBlocked, { readonly brand: unique symbol }>()(
  "HookBlocked",
  { reason: Schema.String },
) {
  public override readonly [Runtime.errorExitCode] = EXIT_BLOCKING;
  public override readonly [Runtime.errorReported] = false;
}

/**
 * Tells whether an error is a hook blocking its action.
 * @internal
 */
export const isHookBlocked = Schema.is(HookBlocked);

/**
 * Blocks the action a hook guards, with the reason Claude sees.
 * @internal
 */
export const blockHook = (reason: string): Effect.Effect<never, HookBlocked> =>
  Effect.fail(HookBlocked.make({ reason }));

/**
 * Reads everything on standard input as text.
 * @internal
 * @hime5 node-repo.hook-io.read-stdin
 */
export const readStdin: Effect.Effect<string, never, Stdio.Stdio> = Effect.gen(
  function* readStdin() {
    const stdio = yield* Stdio.Stdio;
    return yield* stdio.stdin.pipe(Stream.decodeText, Stream.mkString, Effect.orDie);
  },
);

/**
 * Reads the JSON a hook receives on standard input and checks it against a schema.
 * @internal
 */
export const readHookInput = <Codec extends Schema.Top>(
  schema: Codec,
): Effect.Effect<Codec["Type"], Schema.SchemaError, Stdio.Stdio | Codec["DecodingServices"]> =>
  Effect.gen(function* read() {
    const text = yield* readStdin;
    const json = Schema.fromJsonString(schema);
    return yield* Schema.decodeEffect(json)(text);
  });

/**
 * Writes text to standard output.
 * @internal
 */
export const writeStdout = (text: string): Effect.Effect<void, never, Stdio.Stdio> =>
  Effect.gen(function* toStdout() {
    const stdio = yield* Stdio.Stdio;
    yield* Stream.make(text).pipe(Stream.run(stdio.stdout()), Effect.orDie);
  });

/**
 * Writes text to standard error.
 * @internal
 */
export const writeStderr = (text: string): Effect.Effect<void, never, Stdio.Stdio> =>
  Effect.gen(function* toStderr() {
    const stdio = yield* Stdio.Stdio;
    yield* Stream.make(text).pipe(Stream.run(stdio.stderr()), Effect.orDie);
  });

/**
 * Writes the JSON a hook answers with on standard output.
 * @internal
 */
export const writeHookOutput =
  <Codec extends Schema.Top>(schema: Codec) =>
  (value: Codec["Type"]): Effect.Effect<void, never, Stdio.Stdio | Codec["EncodingServices"]> =>
    Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
      Effect.orDie,
      Effect.flatMap(writeStdout),
    );
