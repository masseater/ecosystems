import {
  readHookInput,
  runHookWith,
  writeHookOutput,
} from "@r_masseater/masseater-utils/plugin-kit";
import type { Platform } from "@r_masseater/masseater-utils/plugin-kit";
import { Array as Arr, Effect, Layer, Option, Record, Schema, pipe } from "effect";
import type { Stdio } from "effect";

import { HookInputs } from "#/entities/hook-input/index.ts";
import type { HookEvent } from "#/entities/hook-input/index.ts";
import { HookOutputSchema } from "#/entities/hook-output/index.ts";
import type { HookOutput } from "#/entities/hook-output/index.ts";

import type { Hook, InputOf, Triggers } from "./define-hook.ts";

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

// Claude Code sends tool inputs that its own schemas describe, so they are not decoded again.
const typed = <On extends Triggers>(input: unknown): InputOf<On> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  input as InputOf<On>;

/**
 * Reads the hook's input from stdin, runs the hook and writes its answer to stdout.
 * @internal
 */
export const handle = <On extends Triggers, Failure, Requirements>(
  hook: Hook<On, Failure, Requirements>,
): Effect.Effect<void, Failure | Schema.SchemaError, Requirements | Stdio.Stdio> =>
  Effect.gen(function* handleEvent() {
    const input = yield* readHookInput(inputSchemaOf(hook.on));
    const output = yield* hook.run(typed<On>(input));
    const answer = answerOf(output);
    const text = yield* encodeAnswer(answer).pipe(Effect.orDie);
    if (text === SILENT) {
      return;
    }
    yield* writeOutput(answer);
  });

/**
 * Runs the hook as the entry point of its module, with the Node.js platform and tracing.
 * @stability unstable
 */
export const runHook = <On extends Triggers, Failure>(
  hook: Hook<On, Failure, Platform>,
  serviceName: string,
): void => {
  runHookWith({ serviceName, services: Layer.empty })(handle(hook));
};

/**
 * Runs the hook like `runHook`, with services it needs beyond the Node.js platform.
 * @stability unstable
 */
export const runHookWithServices = <On extends Triggers, Failure, Provided, LayerFailure>(
  hook: Hook<On, Failure, Platform | Provided>,
  options: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>,
): void => {
  runHookWith(options)(handle(hook));
};
