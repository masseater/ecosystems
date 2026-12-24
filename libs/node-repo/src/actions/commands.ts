import {
  Array as Arr,
  Config,
  Console,
  Effect,
  FileSystem,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { SecureRandom } from "effect/crypto";

import { escapedMessage } from "#/workflow-command/index.ts";

/** @hime5 node-repo.actions.commands.appended */
type Appended = Effect.Effect<
  void,
  Config.ConfigError | PlatformError.PlatformError,
  FileSystem.FileSystem
>;

/** @hime5 node-repo.actions.commands.line-break */
const LINE_BREAK = "\n";

const assignmentOf = ([name, value]: readonly [string, string]): string => {
  if (!Str.includes(LINE_BREAK)(value)) {
    return `${name}=${value}\n`;
  }
  const end = `end-${SecureRandom.uuidV4Unsafe()}`;
  return `${name}<<${end}\n${value}\n${end}\n`;
};

const appendTo =
  (variable: string) =>
  (entries: Readonly<Record<string, string>>): Appended =>
    Effect.gen(function* appended() {
      const path = yield* Config.String(variable);
      const fs = yield* FileSystem.FileSystem;
      const lines = pipe(Rec.toEntries(entries), Arr.map(assignmentOf), Arr.join(""));
      yield* fs.writeFileString(path, lines, { flag: "a" });
    });

/** @stability experimental */
export const writeOutputs = (outputs: Readonly<Record<string, string>>): Appended =>
  appendTo("GITHUB_OUTPUT")(outputs);

/** @stability experimental */
export const setEnv = (variables: Readonly<Record<string, string>>): Appended =>
  appendTo("GITHUB_ENV")(variables);

/** @stability experimental */
export const mask = (value: string): Effect.Effect<void> =>
  Console.log(`::add-mask::${escapedMessage(value)}`);
