import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, expectTypeOf, it, layer } from "@effect/vitest";
import type { Path } from "effect";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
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

import { addContext, defineHook, deny } from "#/claude/index.ts";
import type { InputOf } from "#/claude/index.ts";

import { handleHook as handle } from "./run-hook.ts";

/**
 * Common Claude Code hook payload fields every test input shares.
 * @hime5 agent-effect-plugins.test.run-hook.base
 */
const base = { session_id: "s", transcript_path: "/t.jsonl", cwd: "/" };

/** Encodes a hook payload into the JSON text fed on stdin. */
const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** Parses the JSON text a hook wrote to stdout. */
const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** Turns text into the byte stream a hook reads as stdin. */
const stdinOf = (text: string): Stdio.Stdio["stdin"] => Stream.make(new TextEncoder().encode(text));

/** Runs a hook program with a payload on stdin and collects what it wrote to stdout. */
const written = Effect.fn("written")(function* written<Failure>(
  input: object,
  program: Effect.Effect<void, Failure, Stdio.Stdio | FileSystem.FileSystem | Path.Path>,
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

/**
 * Fixture hook on Bash and Write calls that denies commands starting with rm.
 * @hime5 agent-effect-plugins.test.run-hook.guard
 */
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

/**
 * Fixture hook on session start and prompt submit that echoes the source or prompt as context.
 * @hime5 agent-effect-plugins.test.run-hook.both
 */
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

/** Claude Code PreToolUse payload for a tool and its input. */
const toolCall = (tool: string, toolInput: object): object => ({
  ...base,
  hook_event_name: "PreToolUse",
  tool_name: tool,
  tool_input: toolInput,
  tool_use_id: "t",
});

/**
 * Checks that a denying hook writes a PreToolUse permission decision with its reason.
 * @hime5 agent-effect-plugins.test.run-hook.answers-with-the-decision
 */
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

/**
 * Checks that a hook returning an empty answer prints nothing.
 * @hime5 agent-effect-plugins.test.run-hook.writes-nothing-when-silent
 */
const writesNothingWhenSilent = Effect.gen(function* writesNothingWhenSilent() {
  const text = yield* written(toolCall("Write", { file_path: "/a", content: "" }), handle(guard));

  expect(text).toBe("");
});

/**
 * Checks that a hook on several events answers the prompt submit event with its context.
 * @hime5 agent-effect-plugins.test.run-hook.takes-each-of-its-events
 */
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

/**
 * Common Antigravity hook payload fields every Antigravity test input shares.
 * @hime5 agent-effect-plugins.test.run-hook.conversation
 */
const conversation = {
  conversationId: "c1",
  transcriptPath: "/t.jsonl",
  cwd: "/repo",
  workspacePaths: ["/repo"],
};

/** Antigravity PreToolUse payload for a tool name and its arguments. */
const antigravityCall = (name: string, args: object): object => ({
  ...conversation,
  hookEventName: "PreToolUse",
  toolCall: { id: "t", name, args },
});

/** Runs the guard on a payload and parses its answer. */
const decidedIn = Effect.fn("decidedIn")(function* decidedIn(input: object) {
  const text = yield* written(input, handle(guard));
  return yield* decodeJson(text);
});

/**
 * Checks that Antigravity tool names map to Claude Code ones so the guard denies, allows and passes
 * unlisted tools.
 * @hime5 agent-effect-plugins.test.run-hook.answers-antigravity-tool-calls
 */
const answersAntigravityToolCalls = Effect.gen(function* answersAntigravityToolCalls() {
  const denied = yield* decidedIn(antigravityCall("run_command", { CommandLine: "rm -r build" }));
  const allowed = yield* decidedIn(antigravityCall("write_file", { Path: "/a", Content: "" }));
  const unlisted = yield* decidedIn(antigravityCall("read_file", { Path: "/a" }));

  expect([denied, allowed, unlisted]).toStrictEqual([
    { decision: "deny", reason: "no rm" },
    { decision: "allow" },
    { decision: "allow" },
  ]);
});

/** Antigravity PreInvocation payload carrying the user's last input. */
const prompted = (prompt: string): object => ({
  ...conversation,
  hookEventName: "PreInvocation",
  lastUserInput: prompt,
  invocationNum: 0,
});

/** Runs the prompt hook on a payload and parses its answer. */
const promptAnswer = Effect.fn("promptAnswer")(function* promptAnswer(input: object) {
  const text = yield* written(input, handle(both));
  return yield* decodeJson(text);
});

/**
 * Checks that a repeated Antigravity prompt gets its context injected only the first time.
 * @hime5 agent-effect-plugins.test.run-hook.injects-once-per-prompt
 */
const injectsOncePerPrompt = Effect.gen(function* injectsOncePerPrompt() {
  const fs = yield* FileSystem.FileSystem;
  const cache = yield* fs.makeTempDirectoryScoped({ prefix: "agent-effect-plugins-" });
  const answers = yield* Effect.forEach(
    [prompted("hi"), prompted("hi"), prompted("next")],
    promptAnswer,
    {
      concurrency: 1,
    },
  ).pipe(
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({ XDG_CACHE_HOME: cache }),
    ),
  );

  expect(answers).toStrictEqual([
    { injectSteps: [{ systemMessage: { systemMessage: "hi" } }] },
    {},
    { injectSteps: [{ systemMessage: { systemMessage: "next" } }] },
  ]);
});

/**
 * Checks that an Antigravity session start is answered with the context as a system message.
 * @hime5 agent-effect-plugins.test.run-hook.starts-the-session-in-antigravity
 */
const startsTheSessionInAntigravity = Effect.gen(function* startsTheSessionInAntigravity() {
  const text = yield* written({ ...conversation, hookEventName: "SessionStart" }, handle(both));
  const answer = yield* decodeJson(text);

  expect(answer).toStrictEqual({
    injectSteps: [{ systemMessage: { systemMessage: "startup" } }],
  });
});

layer(nodeServices)("handle", (test) => {
  test.effect("answers with the hook's decision", () => answersWithTheDecision);

  test.effect("writes nothing when the hook has nothing to say", () => writesNothingWhenSilent);

  test.effect("takes each of its events", () => takesEachOfItsEvents);

  test.effect(
    "answers Antigravity tool calls by their Claude Code names",
    () => answersAntigravityToolCalls,
  );

  test.effect("runs a prompt hook once for each Antigravity prompt", () =>
    injectsOncePerPrompt.pipe(Effect.scoped),
  );

  test.effect(
    "adds Antigravity's session context as a system message",
    () => startsTheSessionInAntigravity,
  );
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
