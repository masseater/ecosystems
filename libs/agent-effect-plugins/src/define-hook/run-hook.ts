import { start } from "@r_masseater/node-repo/command";
import { localStore } from "@r_masseater/node-repo/local-state";
import { Array as Arr, Effect, Option, Record, Schema, pipe } from "effect";
import type { Layer, Stdio } from "effect";
import { Argument, Command } from "effect/cli";
import { KeyValueStore } from "effect/persistence";
import { SqlClient } from "effect/sql";

import {
  AntigravityInputSchema,
  AntigravityOutputSchema,
  isAntigravityInput,
} from "#/antigravity/index.ts";
import type { AntigravityInput, AntigravityOutput } from "#/antigravity/index.ts";
import { HookInputs, HookOutputSchema, matchesOf } from "#/claude/index.ts";
import type { Hook, HookEvent, HookInput, HookOutput, InputOf, Triggers } from "#/claude/index.ts";

import {
  antigravityOutputOf,
  claudeEventOf,
  claudeInputOf,
  neutralOutputOf,
} from "./antigravity.ts";
import { readInput, writeAnswer } from "./hook-io.ts";

type Started = Awaited<Parameters<typeof start>[1]>["command"];

/** @hime5 agent-effect-plugins.run-hook.platform */
type Platform = Command.Services<Started>;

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

const answerOf = (output: HookOutput<HookEvent>): (typeof HookOutputSchema)["Type"] => output;

/** @hime5 agent-effect-plugins.run-hook.silent-answer */
const SILENT = "{}";

const encodeAnswer = Schema.encodeEffect(Schema.fromJsonString(HookOutputSchema));

/** @hime5 agent-effect-plugins.run-hook.event-call */
const EventCall = Schema.Struct({
  hook_event_name: Schema.Literals(EVENTS),
  tool_name: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Schema.String),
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
    Option.flatMap(({ hook_event_name: event, tool_name: tool, source }) =>
      Option.all([
        pipe(
          Option.fromUndefinedOr(on[event]),
          Option.flatMapNullishOr((trigger) => trigger.matcher),
        ),
        Option.fromUndefinedOr(tool ?? source),
      ]),
    ),
    Option.match({ onNone: () => true, onSome: ([matcher, value]) => matchesOf(matcher)(value) }),
  );

const decodeAntigravity = Schema.decodeUnknownEffect(AntigravityInputSchema);

const encodeAntigravity = Schema.encodeEffect(Schema.fromJsonString(AntigravityOutputSchema));

/** @hime5 agent-effect-plugins.run-hook.prompts */
const prompts = localStore({ owner: "agent-effect-plugins", name: "pre-invocation" });

/** @hime5 agent-effect-plugins.run-hook.prompt-seen */
const PromptSeen = Schema.fromJsonString(
  Schema.Struct({ prompt: Schema.String, invocation: Schema.Finite }),
);

type Seen = typeof PromptSeen.Type;

/** @hime5 agent-effect-plugins.run-hook.unnumbered */
const UNNUMBERED = -1;

const follows =
  ({ prompt, invocation }: Seen) =>
  (before: Seen): boolean =>
    before.prompt === prompt && (invocation === UNNUMBERED || invocation > before.invocation);

const freshPrompt = (entry: string, input: AntigravityInput): Effect.Effect<boolean> => {
  const key = `${input.conversationId ?? ""}\0${new URL(entry).pathname}`;
  const now: Seen = {
    prompt: input.lastUserInput ?? "",
    invocation: input.invocationNum ?? UNNUMBERED,
  };
  return Effect.gen(function* compareAndKeep() {
    const sql = yield* SqlClient.SqlClient;
    const store = yield* KeyValueStore.KeyValueStore;
    return yield* sql.withTransaction(
      Effect.gen(function* compare() {
        const before = yield* store.get(key);
        const text = yield* Schema.encodeEffect(PromptSeen)(now);
        yield* store.set(key, text);
        return !pipe(
          Option.fromUndefinedOr(before),
          Option.flatMap(Schema.decodeUnknownOption(PromptSeen)),
          Option.exists(follows(now)),
        );
      }),
    );
  }).pipe(
    Effect.provide([prompts]),
    Effect.orElseSucceed(() => true),
  );
};

const handleClaude = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  raw: unknown,
): Effect.Effect<void, Failure | Schema.SchemaError | ToolNotListed, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleEvent() {
    const decoded = yield* Schema.decodeUnknownEffect(inputSchemaOf(hook.on))(raw);
    const input = yield* Effect.filterOrFail(Effect.succeed(decoded), isFor(hook.on), notListed);
    const output = yield* hook.run(input);
    const text = yield* encodeAnswer(answerOf(output)).pipe(Effect.orDie);
    if (text === SILENT) {
      return;
    }
    yield* writeAnswer(text);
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
    return yield* hook
      .run(decoded)
      .pipe(Effect.map((output) => antigravityOutputOf(event, answerOf(output), input)));
  });

const answerAntigravity = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
  input: AntigravityInput,
  event: HookEvent,
): Effect.Effect<AntigravityOutput, Failure | Schema.SchemaError, Requirements> =>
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
): Effect.Effect<void, Failure | Schema.SchemaError, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleForAntigravity() {
    const input = yield* decodeAntigravity(raw);
    const answer = yield* Option.match(claudeEventOf(input.hookEventName), {
      onNone: () => Effect.succeed<AntigravityOutput>({}),
      onSome: (event) => answerAntigravity(hook, input, event),
    });
    yield* encodeAntigravity(answer).pipe(Effect.orDie, Effect.flatMap(writeAnswer));
  });

/** @internal */
export const handleHook = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
): Effect.Effect<void, Failure | Schema.SchemaError | ToolNotListed, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleInput() {
    const raw = yield* readInput;
    if (isAntigravityInput(raw) && !isClaudeInput(raw)) {
      return yield* handleAntigravity(hook, raw);
    }
    return yield* handleClaude(hook, raw);
  });

/** @hime5 agent-effect-plugins.run-hook.unversioned */
const UNVERSIONED = { version: "0.0.0" };

/** @hime5 agent-effect-plugins.run-hook.launch-words */
const launchWords = { words: Argument.String("word").pipe(Argument.variadic()) };

/** @stability unstable */
export const runHook = <On extends Triggers, Failure>(
  hook: Hook<On, Failure, Platform>,
  serviceName: string,
): void => {
  start(UNVERSIONED, {
    command: Command.make(serviceName, launchWords, () => handleHook(hook)),
  });
};

/** @stability unstable */
export const runHookWithServices = <On extends Triggers, Failure, Provided, LayerFailure>(
  hook: Hook<On, Failure, Platform | Provided>,
  {
    serviceName,
    services,
  }: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>,
): void => {
  start(UNVERSIONED, {
    command: Command.make(serviceName, launchWords, () => handleHook(hook)).pipe(
      Command.provide(services),
    ),
  });
};
