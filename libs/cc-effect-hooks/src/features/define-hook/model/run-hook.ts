import {
  readHookInput,
  runHookWith,
  writeHookOutput,
} from "@r_masseater/masseater-utils/plugin-kit";
import type { Platform } from "@r_masseater/masseater-utils/plugin-kit";
import { Array as Arr, Effect, Layer, Option, Record, Schema, pipe } from "effect";
import type { Stdio } from "effect";

import { HookInputs, HookOutputSchema } from "#/entities/hook/index.ts";
import type {
  Hook,
  HookEvent,
  HookInput,
  HookOutput,
  InputOf,
  Triggers,
} from "#/entities/hook/index.ts";

type InputSchema = (typeof HookInputs)[HookEvent];

const schemaOf =
  (on: Triggers) =>
  (event: HookEvent): Option.Option<InputSchema> =>
    pipe(
      Option.fromUndefinedOr<unknown>(on[event]),
      Option.map((): InputSchema => HookInputs[event]),
    );

const EVENTS = Record.keys(HookInputs);

const inputSchemaOf = (on: Triggers): Schema.Union<readonly InputSchema[]> => {
  const pick = schemaOf(on);
  return Schema.Union(pipe(EVENTS, Arr.map(pick), Arr.getSomes));
};

const writeOutput = writeHookOutput(HookOutputSchema);

const answerOf = (output: HookOutput<HookEvent>): (typeof HookOutputSchema)["Type"] => output;

const SILENT = "{}";

const encodeAnswer = Schema.encodeEffect(Schema.fromJsonString(HookOutputSchema));
const EventCall = Schema.Struct({
  hook_event_name: Schema.Literals(EVENTS),
  tool_name: Schema.optionalKey(Schema.String),
});

const eventCallOf = Schema.decodeUnknownOption(EventCall);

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

/** @internal */
export const handle = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
): Effect.Effect<void, Failure | Schema.SchemaError | ToolNotListed, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleEvent() {
    const decoded = yield* readHookInput(inputSchemaOf(hook.on));
    const input = yield* Effect.filterOrFail(Effect.succeed(decoded), isFor(hook.on), notListed);
    const output = yield* hook.run(input);
    const answer = answerOf(output);
    const text = yield* encodeAnswer(answer).pipe(Effect.orDie);
    if (text === SILENT) {
      return;
    }
    yield* writeOutput(answer);
  });

/** @stability unstable */
export const runHook = <On extends Triggers, Failure>(
  hook: Hook<On, Failure, Platform>,
  serviceName: string,
): void => {
  runHookWith({ serviceName, services: Layer.empty })(handle(hook));
};

/** @stability unstable */
export const runHookWithServices = <On extends Triggers, Failure, Provided, LayerFailure>(
  hook: Hook<On, Failure, Platform | Provided>,
  options: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>,
): void => {
  runHookWith(options)(handle(hook));
};
