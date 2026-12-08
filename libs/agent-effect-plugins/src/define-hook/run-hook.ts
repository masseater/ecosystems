import {
  HookBlocked,
  cacheRootEffect,
  readHookInput,
  runHookWith,
  writeHookOutput,
} from "@r_masseater/node-repo/plugin-kit";
import type { Platform } from "@r_masseater/node-repo/plugin-kit";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Record,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { Stdio } from "effect";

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

type InputSchema = (typeof HookInputs)[HookEvent];

const schemaOf =
  (on: Triggers) =>
  (event: HookEvent): Option.Option<InputSchema> =>
    pipe(
      Option.fromUndefinedOr<unknown>(on[event]),
      Option.map((): InputSchema => HookInputs[event]),
    );

/** @hime5 agent-effect-plugins.run-hook.events Every hook event Claude Code can fire, in declaration order. */
const EVENTS = Record.keys(HookInputs);

const inputSchemaOf = (on: Triggers): Schema.Union<readonly InputSchema[]> => {
  const pick = schemaOf(on);
  return Schema.Union(pipe(EVENTS, Arr.map(pick), Arr.getSomes));
};

const writeOutput = writeHookOutput(HookOutputSchema);

const answerOf = (output: HookOutput<HookEvent>): (typeof HookOutputSchema)["Type"] => output;

/** @hime5 agent-effect-plugins.run-hook.silent-answer Encoded answer with nothing in it, which is not written so Claude Code sees no output. */
const SILENT = "{}";

const encodeAnswer = Schema.encodeEffect(Schema.fromJsonString(HookOutputSchema));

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

const isBlocked = Schema.is(HookBlocked);

const decodeAntigravity = Schema.decodeUnknownEffect(AntigravityInputSchema);

const writeAntigravity = writeHookOutput(AntigravityOutputSchema);

/** @hime5 agent-effect-plugins.run-hook.unsafe-file-characters Characters that may not appear in a state file name and are replaced. */
const SAFE = /[^\w.-]/gu;

const safe = Str.replaceAll(SAFE, "_");

/** @hime5 agent-effect-plugins.run-hook.state-directory Cache folder where the last prompt each hook saw per Antigravity conversation is kept. */
const STATE_DIRECTORY = ["agent-effect-plugins", "pre-invocation"];

const stateFileOf = Effect.fn("stateFileOf")(function* stateFileOf(
  entry: string,
  input: AntigravityInput,
) {
  const path = yield* Path.Path;
  const directory = yield* cacheRootEffect(STATE_DIRECTORY);
  const name = safe(path.basename(new URL(entry).pathname));
  return { directory, file: path.join(directory, `${safe(input.conversationId ?? "")}-${name}`) };
});

const freshPrompt = Effect.fn("freshPrompt")(
  function* freshPrompt(entry: string, input: AntigravityInput) {
    const fs = yield* FileSystem.FileSystem;
    const { directory, file } = yield* stateFileOf(entry, input);
    const prompt = input.lastUserInput ?? "";
    const seen = yield* fs.readFileString(file).pipe(Effect.option);
    if (Option.contains(seen, prompt)) {
      return false;
    }
    yield* fs.makeDirectory(directory, { recursive: true });
    yield* fs.writeFileString(file, prompt);
    return true;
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
