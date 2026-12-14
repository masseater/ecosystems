import { stripVTControlCharacters } from "node:util";

import { Array as Arr, Duration, Effect, Schema, Stream, String as Str } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 node-repo.process.success */
const SUCCESS = 0;

/** @hime5 node-repo.process.force-kill-after-seconds */
const FORCE_KILL_AFTER_SECONDS = 10;

/** @hime5 node-repo.process.force-kill-after */
const FORCE_KILL_AFTER = Duration.seconds(FORCE_KILL_AFTER_SECONDS);

const taggedError = Schema.TaggedError;

export class CommandFailed extends taggedError<CommandFailed, { readonly brand: unique symbol }>()(
  "CommandFailed",
  { message: Schema.String },
) {}

/** @hime5 node-repo.process.command */
export interface Command {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly forceKillAfter?: Duration.Input;
}

/** @internal */
export type Spawned<Success> = Effect.Effect<
  Success,
  CommandFailed | PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
>;

const failed = ({ command, args }: Command): CommandFailed =>
  CommandFailed.make({ message: `${command} ${Arr.join(args, " ")} failed` });

const exitCodeOf = Effect.fn("exitCodeOf")(function* exitCodeOf({
  command,
  args,
  env,
  cwd,
  forceKillAfter = FORCE_KILL_AFTER,
}: Command) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* spawner.exitCode(
    ChildProcess.make(command, args, {
      cwd,
      env,
      extendEnv: true,
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
      forceKillAfter,
    }),
  );
});

const succeedsWith = (command: Command): Spawned<boolean> =>
  exitCodeOf(command).pipe(Effect.map((code) => code === SUCCESS));

const mustSucceedWith = (command: Command): Spawned<void> =>
  succeedsWith(command).pipe(
    Effect.filterOrFail(
      (passed) => passed,
      () => failed(command),
    ),
    Effect.asVoid,
  );

const collected = Effect.fn("collected")(function* collected({
  command,
  args,
  env,
  cwd,
  forceKillAfter = FORCE_KILL_AFTER,
}: Command) {
  const handle = yield* ChildProcess.make(command, args, {
    cwd,
    env,
    extendEnv: true,
    stdin: "ignore",
    stderr: "inherit",
    forceKillAfter,
  });
  const [output, code] = yield* Effect.all(
    [
      handle.stdout.pipe(
        Stream.decodeText(),
        Stream.mkString,
        Effect.map(stripVTControlCharacters),
      ),
      handle.exitCode,
    ],
    { concurrency: "unbounded" },
  );
  return { output, code };
});

const outputWith = (command: Command): Spawned<string> =>
  collected(command).pipe(
    Effect.scoped,
    Effect.filterOrFail(
      ({ code }) => code === SUCCESS,
      () => failed(command),
    ),
    Effect.map(({ output }) => Str.trim(output)),
  );

/** @hime5 node-repo.process.captured */
export interface Captured {
  readonly valid: boolean;
  readonly output: string;
}

/** @hime5 node-repo.process.captured-command */
export type CapturedCommand = Command & Readonly<{ output?: "all" | "stdout" }>;

const capturedWith = ({
  command,
  args,
  env,
  cwd,
  forceKillAfter = FORCE_KILL_AFTER,
  output = "all",
}: CapturedCommand): Effect.Effect<
  Captured,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* captured() {
    const handle = yield* ChildProcess.make(command, args, {
      cwd,
      env,
      extendEnv: true,
      stdin: "ignore",
      forceKillAfter,
    });
    const [text, code] = yield* Effect.all(
      [
        handle[output].pipe(
          Stream.decodeText(),
          Stream.mkString,
          Effect.map(stripVTControlCharacters),
        ),
        handle.exitCode,
      ],
      { concurrency: "unbounded" },
    );
    return { valid: code === SUCCESS, output: text };
  }).pipe(Effect.scoped);

/** @internal */
export const captured = capturedWith;

/** @internal */
export const succeeds = succeedsWith;

/** @internal */
export const mustSucceed = mustSucceedWith;

const finishedWith = (command: Command): Spawned<Readonly<{ output: string; code: number }>> =>
  Effect.scoped(collected(command));

/** @internal */
export const outputOf = outputWith;

/** @internal */
export const finished = finishedWith;
