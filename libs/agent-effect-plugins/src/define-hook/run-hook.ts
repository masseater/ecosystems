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

/** Decoder of the payload of any one hook event. */
type InputSchema = (typeof HookInputs)[HookEvent];

/** Picks the payload decoder of an event when the hook subscribes to it. */
const schemaOf =
  (on: Triggers) =>
  (event: HookEvent): Option.Option<InputSchema> =>
    pipe(
      Option.fromUndefinedOr<unknown>(on[event]),
      Option.map((): InputSchema => HookInputs[event]),
    );

/**
 * Every hook event Claude Code can fire, in declaration order.
 * @hime5 agent-effect-plugins.run-hook.events
 */
const EVENTS = Record.keys(HookInputs);

/** Builds a decoder that accepts only the payloads of the events a hook subscribes to. */
const inputSchemaOf = (on: Triggers): Schema.Union<readonly InputSchema[]> => {
  const pick = schemaOf(on);
  return Schema.Union(pipe(EVENTS, Arr.map(pick), Arr.getSomes));
};

/** Writes a Claude Code hook answer to stdout as JSON. */
const writeOutput = writeHookOutput(HookOutputSchema);

/** Widens a hook's event-specific answer to the shape the answer encoder accepts. */
const answerOf = (output: HookOutput<HookEvent>): (typeof HookOutputSchema)["Type"] => output;

/**
 * Encoded answer with nothing in it, which is not written so Claude Code sees no output.
 * @hime5 agent-effect-plugins.run-hook.silent-answer
 */
const SILENT = "{}";

/** Encodes a hook answer as a JSON string, to tell whether it says anything. */
const encodeAnswer = Schema.encodeEffect(Schema.fromJsonString(HookOutputSchema));

/** Event name and optional tool name read from a payload to decide whether a hook should run. */
const EventCall = Schema.Struct({
  hook_event_name: Schema.Literals(EVENTS),
  tool_name: Schema.optionalKey(Schema.String),
});

/** Reads the event and tool name of a payload, if it has them. */
const eventCallOf = Schema.decodeUnknownOption(EventCall);

/** Recognizes a Claude Code payload by its event name field, as opposed to an Antigravity one. */
const isClaudeInput = Schema.is(Schema.Struct({ hook_event_name: Schema.String }));

/** Base for the tagged errors this module raises. */
const taggedError = Schema.TaggedError;

export class ToolNotListed extends taggedError<ToolNotListed, { readonly brand: unique symbol }>()(
  "ToolNotListed",
  { event: Schema.String, tool: Schema.String },
) {}

/** Tells whether a tool name is among the tools a trigger lists. */
const listed = (tools: readonly string[], tool: string | undefined): boolean =>
  pipe(
    Option.fromUndefinedOr(tool),
    Option.exists((name) => Arr.contains(tools, name)),
  );

/** Tells whether a decoded payload is for an event and tool the hook subscribes to. */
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

/** Error raised when a payload names a tool the hook did not list. */
const notListed = (input: HookInput<HookEvent>): ToolNotListed =>
  ToolNotListed.make({
    event: input.hook_event_name,
    tool: pipe(
      eventCallOf(input),
      Option.flatMapNullishOr(({ tool_name: tool }) => tool),
      Option.getOrElse(() => ""),
    ),
  });

/**
 * Tells whether a trigger's matcher pattern accepts the payload's tool, treating a missing or
 * invalid pattern as a match.
 */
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

/** Recognizes the failure a hook raises to block an action. */
const isBlocked = Schema.is(HookBlocked);

/** Decodes a payload sent by Antigravity rather than Claude Code. */
const decodeAntigravity = Schema.decodeUnknownEffect(AntigravityInputSchema);

/** Writes an Antigravity hook answer to stdout as JSON. */
const writeAntigravity = writeHookOutput(AntigravityOutputSchema);

/**
 * Characters that may not appear in a state file name and are replaced.
 * @hime5 agent-effect-plugins.run-hook.unsafe-file-characters
 */
const SAFE = /[^\w.-]/gu;

/** Replaces characters unfit for a file name with underscores. */
const safe = Str.replaceAll(SAFE, "_");

/**
 * Cache folder where the last prompt each hook saw per Antigravity conversation is kept.
 * @hime5 agent-effect-plugins.run-hook.state-directory
 */
const STATE_DIRECTORY = ["agent-effect-plugins", "pre-invocation"];

/** Locates the file that remembers the last prompt a hook saw in an Antigravity conversation. */
const stateFileOf = Effect.fn("stateFileOf")(function* stateFileOf(
  entry: string,
  input: AntigravityInput,
) {
  const path = yield* Path.Path;
  const directory = yield* cacheRootEffect(STATE_DIRECTORY);
  const name = safe(path.basename(new URL(entry).pathname));
  return { directory, file: path.join(directory, `${safe(input.conversationId ?? "")}-${name}`) };
});

/**
 * Tells whether an Antigravity prompt is new to this hook and records it, since Antigravity repeats
 * the prompt event.
 */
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

/**
 * Decodes a Claude Code payload, runs the hook on it and writes its answer unless the answer is
 * empty.
 */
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

/** Tells whether a set of triggers subscribes to an event. */
const on = (triggers: Triggers, event: HookEvent): boolean =>
  Option.isSome(Option.fromUndefinedOr<unknown>(triggers[event]));

/**
 * Runs a hook on an Antigravity payload translated to Claude Code's shape and translates the answer
 * back, turning a block into Antigravity's refusal.
 */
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

/**
 * Answers an Antigravity event, giving a neutral answer when the hook does not subscribe or the
 * prompt was already seen.
 */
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

/** Decodes an Antigravity payload, answers it with the hook and writes the answer. */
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

/**
 * Reads a hook payload from stdin and dispatches it to the Claude Code or Antigravity handler.
 * @internal
 */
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

/**
 * Entry point of a hook script: runs the hook on the payload with the platform services and tracing
 * under a service name.
 * @stability unstable
 */
export const runHook = <On extends Triggers, Failure>(
  hook: Hook<On, Failure, Platform>,
  serviceName: string,
): void => {
  runHookWith({ serviceName, services: Layer.empty })(handleHook(hook));
};

/**
 * Entry point of a hook script that also needs services beyond the platform, provided by a layer.
 * @stability unstable
 */
export const runHookWithServices = <On extends Triggers, Failure, Provided, LayerFailure>(
  hook: Hook<On, Failure, Platform | Provided>,
  options: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>,
): void => {
  runHookWith(options)(handleHook(hook));
};
