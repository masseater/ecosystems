import {
  cacheRootEffect,
  readHookInput,
  runHookWith,
  writeHookOutput,
} from "@r_masseater/node-repo/plugin-kit";
import type { blockHook, runHook as runHookSource } from "@r_masseater/node-repo/plugin-kit";
import { withSqliteStore } from "@r_masseater/node-repo/sqlite-store";
import {
  Array as Arr,
  Effect,
  Layer,
  Option,
  Path,
  Predicate,
  Record,
  Result,
  Schema,
  pipe,
} from "effect";
import type { Stdio, FileSystem } from "effect";
import { KeyValueStore } from "effect/persistence";
import { SqlClient } from "effect/sql";

import {
  AntigravityInputSchema,
  AntigravityOutputSchema,
  isAntigravityInput,
} from "#/antigravity/index.ts";
import type { AntigravityInput, AntigravityOutput } from "#/antigravity/index.ts";
import { HookInputs, HookOutputSchema } from "#/claude/index.ts";
import type { Hook, HookEvent, HookInput, HookOutput, InputOf, Triggers } from "#/claude/index.ts";

import {
  antigravityOutputOf,
  blockedOutputOf,
  claudeEventOf,
  claudeInputOf,
  neutralOutputOf,
} from "./antigravity.ts";

type Platform = Effect.Services<Parameters<ReturnType<typeof runHookSource>>[0]>;

type InputSchema = (typeof HookInputs)[HookEvent];

const schemaOf =
  (on: Triggers) =>
  (event: HookEvent): Option.Option<InputSchema> =>
    pipe(
      Option.fromUndefinedOr<unknown>(on[event]),
      Option.map((): InputSchema => HookInputs[event]),
    );

/** @hime5 agent-effect-plugins.run-hook.events */
const EVENTS = Record.keys(HookInputs);

const inputSchemaOf = (on: Triggers): Schema.Union<readonly InputSchema[]> => {
  const pick = schemaOf(on);
  return Schema.Union(pipe(EVENTS, Arr.map(pick), Arr.getSomes));
};

const writeOutput = writeHookOutput(HookOutputSchema);

const answerOf = (output: HookOutput<HookEvent>): (typeof HookOutputSchema)["Type"] => output;

/** @hime5 agent-effect-plugins.run-hook.silent-answer */
const SILENT = "{}";

const encodeAnswer = Schema.encodeEffect(Schema.fromJsonString(HookOutputSchema));

/** @hime5 agent-effect-plugins.run-hook.event-call */
const EventCall = Schema.Struct({
  hook_event_name: Schema.Literals(EVENTS),
  tool_name: Schema.optionalKey(Schema.String),
});

const eventCallOf = Schema.decodeUnknownOption(EventCall);

const isClaudeInput = Schema.is(Schema.Struct({ hook_event_name: Schema.String }));

const taggedError = Schema.TaggedError;

export class ToolNotListed extends taggedError<ToolNotListed, { readonly brand: unique symbol }>()(
  "ToolNotListed",
  { event: Schema.String, tool: Schema.String },
) {}

const listed = (tools: readonly string[], tool: string | undefined): boolean =>
  pipe(
    Option.fromUndefinedOr(tool),
    Option.exists((name) => Arr.contains(tools, name)),
  );

const isFor =
  <On extends Triggers>(on: On) =>
  (input: unknown): input is InputOf<On> =>
    pipe(
      eventCallOf(input),
      Option.exists(({ hook_event_name: event, tool_name: tool }) =>
        pipe(
          Option.fromUndefinedOr(on[event]),
          Option.flatMapNullishOr((trigger) => trigger.tools),
          Option.match({ onNone: () => true, onSome: (tools) => listed(tools, tool) }),
        ),
      ),
    );

const notListed = (input: HookInput<HookEvent>): ToolNotListed =>
  ToolNotListed.make({
    event: input.hook_event_name,
    tool: pipe(
      eventCallOf(input),
      Option.flatMapNullishOr(({ tool_name: tool }) => tool),
      Option.getOrElse(() => ""),
    ),
  });

const matcherAllows = (on: Triggers, input: HookInput<HookEvent>): boolean =>
  pipe(
    eventCallOf(input),
    Option.flatMap(({ hook_event_name: event, tool_name: tool }) =>
      pipe(
        Option.fromUndefinedOr(on[event]),
        Option.flatMapNullishOr((trigger) => trigger.matcher),
        Option.flatMap((matcher) => Result.getSuccess(Result.try(() => new RegExp(matcher, "u")))),
        Option.map((regex) => regex.test(tool ?? "")),
      ),
    ),
    Option.getOrElse(() => true),
  );

type Blocked = Effect.Error<ReturnType<typeof blockHook>>;

const isBlocked = <Failure>(failure: Failure): failure is Failure & Blocked =>
  Predicate.isTagged(failure, "HookBlocked");

const decodeAntigravity = Schema.decodeUnknownEffect(AntigravityInputSchema);

const writeAntigravity = writeHookOutput(AntigravityOutputSchema);

/** @hime5 agent-effect-plugins.run-hook.state-path */
const STATE_PATH = ["agent-effect-plugins"];

/** @hime5 agent-effect-plugins.run-hook.state-file */
const STATE_FILE = "pre-invocation.db";

const freshPrompt = Effect.fn(
  function* freshPrompt(entry: string, input: AntigravityInput) {
    const path = yield* Path.Path;
    const directory = yield* cacheRootEffect(STATE_PATH);
    const key = `${input.conversationId ?? ""}\0${new URL(entry).pathname}`;
    const prompt = input.lastUserInput ?? "";
    const inStore = withSqliteStore({ file: path.join(directory, STATE_FILE) });
    return yield* Effect.gen(function* seenBefore() {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* KeyValueStore.KeyValueStore;
      return yield* sql.withTransaction(
        Effect.gen(function* compareAndKeep() {
          const seen = yield* store.get(key);
          if (seen === prompt) {
            return false;
          }
          yield* store.set(key, prompt);
          return true;
        }),
      );
    }).pipe(inStore);
  },
  Effect.orElseSucceed(() => true),
);

const handleClaude = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  raw: unknown,
): Effect.Effect<void, Failure | Schema.SchemaError | ToolNotListed, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleEvent() {
    const decoded = yield* Schema.decodeUnknownEffect(inputSchemaOf(hook.on))(raw);
    const input = yield* Effect.filterOrFail(Effect.succeed(decoded), isFor(hook.on), notListed);
    const output = yield* hook.run(input);
    const answer = answerOf(output);
    const text = yield* encodeAnswer(answer).pipe(Effect.orDie);
    if (text === SILENT) {
      return;
    }
    yield* writeOutput(answer);
  });

const on = (triggers: Triggers, event: HookEvent): boolean =>
  Option.isSome(Option.fromUndefinedOr<unknown>(triggers[event]));

const runAntigravity = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  input: AntigravityInput,
  event: HookEvent,
): Effect.Effect<AntigravityOutput, Failure | Schema.SchemaError, Requirements> =>
  Effect.gen(function* runForAntigravity() {
    const decoded = yield* Schema.decodeUnknownEffect(inputSchemaOf(hook.on))(
      claudeInputOf(input, event),
    );
    if (!isFor(hook.on)(decoded) || !matcherAllows(hook.on, decoded)) {
      return neutralOutputOf(event);
    }
    return yield* hook.run(decoded).pipe(
      Effect.map((output) => antigravityOutputOf(event, answerOf(output), input)),
      Effect.catchIf(isBlocked, (blocked) =>
        Effect.succeed(blockedOutputOf(event, blocked.reason, input)),
      ),
    );
  });

const answerAntigravity = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  input: AntigravityInput,
  event: HookEvent,
): Effect.Effect<
  AntigravityOutput,
  Failure | Schema.SchemaError,
  Requirements | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* answerForAntigravity() {
    if (!on(hook.on, event)) {
      return neutralOutputOf(event);
    }
    const fresh = yield* Option.match(
      Option.liftPredicate(event, (name) => name === "UserPromptSubmit"),
      { onNone: () => Effect.succeed(true), onSome: () => freshPrompt(hook.entry, input) },
    );
    if (!fresh) {
      return neutralOutputOf(event);
    }
    return yield* runAntigravity(hook, input, event);
  });

const handleAntigravity = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  raw: unknown,
): Effect.Effect<
  void,
  Failure | Schema.SchemaError,
  Requirements | Stdio.Stdio | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* handleForAntigravity() {
    const input = yield* decodeAntigravity(raw);
    const answer = yield* Option.match(claudeEventOf(input.hookEventName), {
      onNone: () => Effect.succeed<AntigravityOutput>({}),
      onSome: (event) => answerAntigravity(hook, input, event),
    });
    yield* writeAntigravity(answer);
  });

/** @internal */
export const handleHook = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
): Effect.Effect<
  void,
  Failure | Schema.SchemaError | ToolNotListed,
  Requirements | Stdio.Stdio | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* handleInput() {
    const raw = yield* readHookInput(Schema.Unknown);
    if (isAntigravityInput(raw) && !isClaudeInput(raw)) {
      return yield* handleAntigravity(hook, raw);
    }
    return yield* handleClaude(hook, raw);
  });

/** @stability unstable */
export const runHook = <On extends Triggers, Failure>(
  hook: Hook<On, Failure, Platform>,
  serviceName: string,
): void => {
  runHookWith({ serviceName, services: Layer.empty })(handleHook(hook));
};

/** @stability unstable */
export const runHookWithServices = <On extends Triggers, Failure, Provided, LayerFailure>(
  hook: Hook<On, Failure, Platform | Provided>,
  options: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>,
): void => {
  runHookWith(options)(handleHook(hook));
};
