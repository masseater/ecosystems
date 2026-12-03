import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  Predicate,
  Record,
  Ref,
  Schema,
  Sink,
  Stdio,
  Stream,
  String as Str,
  pipe,
} from "effect";

import { addContext, deny } from "#/entities/hook-output/index.ts";

import { defineHook } from "./define-hook.ts";
import type { InputOf } from "./define-hook.ts";
import { handle } from "./run-hook.ts";

const base = { session_id: "s", transcript_path: "/t.jsonl", cwd: "/" };

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const stdinOf = (text: string): Stdio.Stdio["stdin"] => Stream.make(new TextEncoder().encode(text));

const written = Effect.fn("written")(function* written<Failure>(
  input: object,
  program: Effect.Effect<void, Failure, Stdio.Stdio>,
) {
  const chunks = yield* Ref.make<readonly string[]>([]);
  const record = (parts: readonly (string | Uint8Array)[]): Effect.Effect<void> =>
    Ref.update(chunks, Arr.appendAll(Arr.filter(Predicate.isString)(parts)));
  const text = yield* encodeJson(input);
  const stdio = Stdio.make({
    args: Effect.succeed([]),
    stdout: () => Sink.forEachArray(record),
    stderr: () => Sink.drain,
    stdin: stdinOf(text),
  });
  yield* program.pipe(Effect.provideService(Stdio.Stdio, stdio));
  const all = yield* Ref.get(chunks);
  return Arr.join(all, "");
});

const guard = defineHook({
  entry: "file:///plugin/hooks/guard.ts",
  on: { PreToolUse: { tools: ["Bash", "Write"] } },
  run: (input) => {
    if (input.tool_name === "Bash" && Str.startsWith("rm")(input.tool_input.command)) {
      return Effect.succeed(deny("no rm"));
    }
    return Effect.succeed({});
  },
});

const both = defineHook({
  entry: "file:///plugin/hooks/both.ts",
  on: { SessionStart: {}, UserPromptSubmit: {} },
  run: (input) => {
    if (input.hook_event_name === "UserPromptSubmit") {
      return Effect.succeed(addContext("UserPromptSubmit", input.prompt));
    }
    return Effect.succeed(addContext("SessionStart", input.source));
  },
});

const toolCall = (tool: string, toolInput: object): object => ({
  ...base,
  hook_event_name: "PreToolUse",
  tool_name: tool,
  tool_input: toolInput,
  tool_use_id: "t",
});

const answersWithTheDecision = Effect.gen(function* answersWithTheDecision() {
  const text = yield* written(toolCall("Bash", { command: "rm -r build" }), handle(guard));
  const answer = yield* decodeJson(text);

  expect(answer).toStrictEqual({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "no rm",
    },
  });
});

const writesNothingWhenSilent = Effect.gen(function* writesNothingWhenSilent() {
  const text = yield* written(toolCall("Write", { file_path: "/a", content: "" }), handle(guard));

  expect(text).toBe("");
});

const takesEachOfItsEvents = Effect.gen(function* takesEachOfItsEvents() {
  const text = yield* written(
    { ...base, hook_event_name: "UserPromptSubmit", prompt: "hi" },
    handle(both),
  );
  const answer = yield* decodeJson(text);

  expect(answer).toStrictEqual({
    hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "hi" },
  });
});

describe("handle", () => {
  it.effect("answers with the hook's decision", () => answersWithTheDecision);

  it.effect("writes nothing when the hook has nothing to say", () => writesNothingWhenSilent);

  it.effect("takes each of its events", () => takesEachOfItsEvents);
});

describe("defineHook", () => {
  it("types the input of the tools it names", () => {
    const read = defineHook({
      entry: "file:///plugin/hooks/read.ts",
      on: { PostToolUse: { tools: ["Read"] } },
      run: (input) => Effect.succeed(addContext("PostToolUse", input.tool_input.file_path)),
    });

    expectTypeOf<InputOf<typeof read.on>["tool_name"]>().toEqualTypeOf<"Read">();

    expect(pipe(read.on, Record.keys)).toStrictEqual(["PostToolUse"]);
  });
});
