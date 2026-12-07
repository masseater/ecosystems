import {
  Array as Arr,
  Config,
  Console,
  Effect,
  FileSystem,
  Record as Rec,
  Schema,
  pipe,
} from "effect";
import type { PlatformError } from "effect";

/**
 * Effect that appends entries to a GitHub Actions file named by an environment variable, failing
 * when the variable or the file write fails.
 * @internal
 */
export type Appended = Effect.Effect<
  void,
  Config.ConfigError | PlatformError.PlatformError,
  FileSystem.FileSystem
>;

/** Local alias of the Schema tagged error constructor used to declare the workflow failure. */
const taggedError = Schema.TaggedError;

export class WorkflowFailed extends taggedError<
  WorkflowFailed,
  { readonly brand: unique symbol }
>()("WorkflowFailed", { message: Schema.String }) {}

/**
 * Appends name and value lines to the file whose path an environment variable holds, the way GitHub
 * Actions collects outputs and environment.
 */
const appendTo = (variable: string, entries: Readonly<Record<string, string>>): Appended =>
  Effect.gen(function* appended() {
    const path = yield* Config.String(variable);
    const fs = yield* FileSystem.FileSystem;
    const lines = pipe(
      Rec.toEntries(entries),
      Arr.map(([name, value]) => `${name}=${value}\n`),
      Arr.join(""),
    );
    yield* fs.writeFileString(path, lines, { flag: "a" });
  });

/** Records step outputs for later steps of a GitHub Actions job. */
const outputsOf = (outputs: Readonly<Record<string, string>>): Appended =>
  appendTo("GITHUB_OUTPUT", outputs);

/** Exports variables to the environment of later steps in a GitHub Actions job. */
const envOf = (variables: Readonly<Record<string, string>>): Appended =>
  appendTo("GITHUB_ENV", variables);

/**
 * Public entry for recording step outputs of a GitHub Actions job.
 * @internal
 */
export const writeOutputs = outputsOf;

/**
 * Public entry for exporting variables to later steps of a GitHub Actions job.
 * @internal
 */
export const setEnv = envOf;

/** Prints a workflow command that GitHub Actions shows as a warning annotation. */
export const warn = (message: string): Effect.Effect<void> => Console.log(`::warning::${message}`);

/**
 * Prints a workflow command that makes GitHub Actions hide a secret value in every later log line.
 */
export const mask = (value: string): Effect.Effect<void> => Console.log(`::add-mask::${value}`);

/** Prints an error annotation for GitHub Actions and then fails with that message. */
export const fail = Effect.fn("fail")(function* fail(message: string) {
  yield* Console.log(`::error::${message}`);
  return yield* WorkflowFailed.make({ message });
});
