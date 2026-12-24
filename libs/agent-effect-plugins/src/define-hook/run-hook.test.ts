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

/** @hime5 agent-effect-plugins.test.run-hook.base */
const base = { session_id: "s", transcript_path: "/t.jsonl", cwd: "/" };

const encodeJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const stdinOf = (text: string): Stdio.Stdio["stdin"] => Stream.make(new TextEncoder().encode(text));

const written = Effect.fn(function* written<Failure>(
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

/** @hime5 agent-effect-plugins.test.run-hook.guard */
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

/** @hime5 agent-effect-plugins.test.run-hook.both */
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

/** @hime5 agent-effect-plugins.test.run-hook.answers-with-the-decision */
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

/** @hime5 agent-effect-plugins.test.run-hook.writes-nothing-when-silent */
const writesNothingWhenSilent = Effect.gen(function* writesNothingWhenSilent() {
  const text = yield* written(toolCall("Write", { file_path: "/a", content: "" }), handle(guard));

  expect(text).toBe("");
});

/** @hime5 agent-effect-plugins.test.run-hook.takes-each-of-its-events */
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

/** @hime5 agent-effect-plugins.test.run-hook.conversation */
const conversation = {
  conversationId: "c1",
  transcriptPath: "/t.jsonl",
  cwd: "/repo",
  workspacePaths: ["/repo"],
};

const antigravityCall = (name: string, args: object): object => ({
  ...conversation,
  hookEventName: "PreToolUse",
  toolCall: { id: "t", name, args },
});

const decidedIn = Effect.fn(function* decidedIn(input: object) {
  const text = yield* written(input, handle(guard));
  return yield* decodeJson(text);
});

/** @hime5 agent-effect-plugins.test.run-hook.answers-antigravity-tool-calls */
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

const prompted = (prompt: string, invocationNum: number): object => ({
  ...conversation,
  hookEventName: "PreInvocation",
  lastUserInput: prompt,
  invocationNum,
});

/** @hime5 agent-effect-plugins.test.run-hook.invocation */
const INVOCATION = { first: 0, second: 1 } as const;

/** @hime5 agent-effect-plugins.test.run-hook.prompts */
const PROMPTS = [
  prompted("hi", INVOCATION.first),
  prompted("hi", INVOCATION.second),
  prompted("hi", INVOCATION.first),
  prompted("next", INVOCATION.second),
];

const promptAnswer = Effect.fn(function* promptAnswer(input: object) {
  const text = yield* written(input, handle(both));
  return yield* decodeJson(text);
});

/** @hime5 agent-effect-plugins.test.run-hook.injects-once-per-prompt */
const injectsOncePerPrompt = Effect.gen(function* injectsOncePerPrompt() {
  const fs = yield* FileSystem.FileSystem;
  const cache = yield* fs.makeTempDirectoryScoped({ prefix: "agent-effect-plugins-" });
  const answers = yield* Effect.forEach(PROMPTS, promptAnswer, {
    concurrency: 1,
  }).pipe(
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromUnknown({ XDG_CACHE_HOME: cache }),
    ),
  );

  expect(answers).toStrictEqual([
    { injectSteps: [{ systemMessage: { systemMessage: "hi" } }] },
    {},
    { injectSteps: [{ systemMessage: { systemMessage: "hi" } }] },
    { injectSteps: [{ systemMessage: { systemMessage: "next" } }] },
  ]);
});

/** @hime5 agent-effect-plugins.test.run-hook.starts-the-session-in-antigravity */
const startsTheSessionInAntigravity = Effect.gen(function* startsTheSessionInAntigravity() {
  const text = yield* written({ ...conversation, hookEventName: "SessionStart" }, handle(both));
  const answer = yield* decodeJson(text);

  expect(answer).toStrictEqual({
    injectSteps: [{ systemMessage: { systemMessage: "startup" } }],
  });
});

/** @hime5 agent-effect-plugins.test.run-hook.keep-going */
const keepGoing = defineHook({
  entry: "file:///plugin/hooks/keep-going.ts",
  on: { Stop: {} },
  run: () => Effect.succeed({ decision: "block" as const, reason: "run the tests" }),
});

/** @hime5 agent-effect-plugins.test.run-hook.blocks-by-answering */
const blocksByAnswering = Effect.gen(function* blocksByAnswering() {
  const claude = yield* written(
    { ...base, hook_event_name: "Stop", stop_hook_active: false },
    handle(keepGoing),
  ).pipe(Effect.flatMap(decodeJson));
  const antigravity = yield* written(
    { ...conversation, hookEventName: "Stop" },
    handle(keepGoing),
  ).pipe(Effect.flatMap(decodeJson));

  expect([claude, antigravity]).toStrictEqual([
    { decision: "block", reason: "run the tests" },
    { decision: "continue", reason: "run the tests" },
  ]);
});

/** @hime5 agent-effect-plugins.test.run-hook.refuse */
const refuse = Effect.succeed(deny("no"));

const refusing = (matcher: string): Effect.Effect<void, never, Stdio.Stdio> =>
  handle(
    defineHook({
      entry: "file:///plugin/hooks/refuse.ts",
      on: { PreToolUse: { matcher } },
      run: () => refuse,
    }),
  ).pipe(Effect.orDie);

/** @hime5 agent-effect-plugins.test.run-hook.push-tool */
const PUSH = "mcp__github__push";

/** @hime5 agent-effect-plugins.test.run-hook.matcher-case */
type MatcherCase = Readonly<{ matcher: string; tool: string; decision: string }>;

/** @hime5 agent-effect-plugins.test.run-hook.matcher-cases */
const MATCHER_CASES: readonly MatcherCase[] = [
  { matcher: PUSH, tool: "mcp_github_push", decision: "deny" },
  { matcher: PUSH, tool: "mcp_github_push_files", decision: "allow" },
  { matcher: `Edit, ${PUSH}`, tool: "mcp_github_push", decision: "deny" },
  { matcher: "mcp__github", tool: "mcp_github_push", decision: "allow" },
  { matcher: "mcp__github__.*", tool: "mcp_github_push_files", decision: "deny" },
  { matcher: "*", tool: "run_command", decision: "deny" },
  { matcher: String.raw`^mcp__github\-x`, tool: "run_command", decision: "allow" },
];

const decodeDecision = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ decision: Schema.String })),
);

const decisionFor = Effect.fn(function* decisionFor({ matcher, tool }: MatcherCase) {
  const text = yield* written(antigravityCall(tool, {}), refusing(matcher));
  const { decision } = yield* decodeDecision(text);
  return decision;
});

/** @hime5 agent-effect-plugins.test.run-hook.compares-a-matcher-like-claude-code */
const comparesAMatcherLikeClaudeCode = Effect.gen(function* comparesAMatcherLikeClaudeCode() {
  const decisions = yield* Effect.forEach(MATCHER_CASES, decisionFor, { concurrency: 1 });

  expect(decisions).toStrictEqual(
    pipe(
      MATCHER_CASES,
      Arr.map(({ decision }) => decision),
    ),
  );
});

const startedBy = (matcher: string): Effect.Effect<void, never, Stdio.Stdio> =>
  handle(
    defineHook({
      entry: "file:///plugin/hooks/started.ts",
      on: { SessionStart: { matcher } },
      run: (input) => Effect.succeed(addContext("SessionStart", input.source)),
    }),
  ).pipe(Effect.orDie);

/** @hime5 agent-effect-plugins.test.run-hook.matches-the-session-source */
const matchesTheSessionSource = Effect.gen(function* matchesTheSessionSource() {
  const session = { ...conversation, hookEventName: "SessionStart" };
  const started = yield* written(session, startedBy("startup|resume"));
  const compacted = yield* written(session, startedBy("compact"));

  expect(started).toContain("startup");
  expect(compacted).toBe("{}");
});

layer(nodeServices)("handle", (test) => {
  test.effect("answers with the hook's decision", () => answersWithTheDecision);

  test.effect("writes nothing when the hook has nothing to say", () => writesNothingWhenSilent);

  test.effect("takes each of its events", () => takesEachOfItsEvents);

  test.effect("a block reaches both agents as an answer", () => blocksByAnswering);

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

  test.effect(
    "compares a matcher of plain names exactly, and any other as a pattern",
    () => comparesAMatcherLikeClaudeCode,
  );

  test.effect(
    "compares the matcher of a session start with its source",
    () => matchesTheSessionSource,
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
