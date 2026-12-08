import { describe, expect, it } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  Exit,
  Predicate,
  Ref,
  Runtime,
  Schema,
  Sink,
  Stdio,
  Stream,
  pipe,
} from "effect";

import { HookBlocked, blockHook, readHookInput, writeHookOutput } from "./hook-io.ts";

/**
 * Exit code Claude Code treats as a blocked hook whose stderr it reads.
 * @hime5 node-repo.test.hook-io.exit-blocking
 */
const EXIT_BLOCKING = 2;

/** Minimal hook payload carrying only the tool name. */
const Input = Schema.Struct({ tool_name: Schema.String });

/** Standard IO that discards output and reads nothing, with selected streams replaced. */
const stdioWith = (overrides: Partial<Stdio.Stdio>): Stdio.Stdio =>
  Stdio.make({
    args: Effect.succeed([]),
    stdout: () => Sink.drain,
    stderr: () => Sink.drain,
    stdin: Stream.empty,
    ...overrides,
  });

/** Standard input stream that yields one text as bytes. */
const stdinOf = (text: string): Stdio.Stdio["stdin"] => Stream.make(new TextEncoder().encode(text));

/**
 * Checks that hook input JSON is decoded with the schema and unknown keys are dropped.
 * @hime5 node-repo.test.hook-io.reads-input
 */
const readsInput = Effect.gen(function* readsInput() {
  const stdio = stdioWith({ stdin: stdinOf(`{"tool_name":"Bash","extra":1}`) });
  const input = yield* readHookInput(Input).pipe(Effect.provideService(Stdio.Stdio, stdio));

  expect(input).toStrictEqual({ tool_name: "Bash" });
});

/**
 * Checks that non-JSON stdin makes reading the hook input fail.
 * @hime5 node-repo.test.hook-io.fails-on-bad-input
 */
const failsOnBadInput = Effect.gen(function* failsOnBadInput() {
  const stdio = stdioWith({ stdin: stdinOf("not json") });
  const exit = yield* readHookInput(Input).pipe(
    Effect.provideService(Stdio.Stdio, stdio),
    Effect.exit,
  );

  expect(Exit.isFailure(exit)).toBe(true);
});

/**
 * Checks that a hook output value is encoded and written to stdout as one JSON line.
 * @hime5 node-repo.test.hook-io.writes-output
 */
const writesOutput = Effect.gen(function* writesOutput() {
  const written = yield* Ref.make<readonly string[]>([]);
  const record = (chunks: readonly (string | Uint8Array)[]): Effect.Effect<void> => {
    const texts = pipe(chunks, Arr.filter(Predicate.isString));
    return Ref.update(written, Arr.appendAll(texts));
  };
  const stdio = stdioWith({ stdout: () => Sink.forEachArray(record) });
  yield* writeHookOutput(Input)({ tool_name: "Edit" }).pipe(
    Effect.provideService(Stdio.Stdio, stdio),
  );
  const lines = yield* Ref.get(written);

  expect(lines).toStrictEqual([`{"tool_name":"Edit"}`]);
});

/**
 * Checks that blocking a hook fails with the reason and maps to the blocking exit code.
 * @hime5 node-repo.test.hook-io.blocks-with-exit-code
 */
const blocksWithExitCode = Effect.gen(function* blocksWithExitCode() {
  const exit = yield* Effect.exit(blockHook("use vp"));

  expect(exit).toStrictEqual(Exit.fail(HookBlocked.make({ reason: "use vp" })));
  expect(HookBlocked.make({ reason: "x" })[Runtime.errorExitCode]).toBe(EXIT_BLOCKING);
});

describe("hook input and output", () => {
  it.effect("decodes the JSON on stdin with the given schema", () => readsInput);

  it.effect("fails with a schema error when stdin is not the expected JSON", () => failsOnBadInput);

  it.effect("writes the encoded value to stdout as JSON", () => writesOutput);

  it.effect(
    "blocks with exit code 2 so that Claude Code reads the reason",
    () => blocksWithExitCode,
  );
});
