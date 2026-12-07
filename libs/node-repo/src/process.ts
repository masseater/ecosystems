import { Array as Arr, Duration, Effect, Schema, Stream, String as Str } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/**
 * Exit code with which a child process reports that it finished without error.
 * @hime5 node-repo.process.success
 */
const SUCCESS = 0;

/**
 * Seconds a child process gets to stop after being asked before it is killed outright.
 * @hime5 node-repo.process.force-kill-after-seconds
 */
const FORCE_KILL_AFTER_SECONDS = 10;

/**
 * Default grace period before an interrupted child process is killed outright, so a hung command
 * cannot block shutdown.
 * @hime5 node-repo.process.force-kill-after
 */
const FORCE_KILL_AFTER = Duration.seconds(FORCE_KILL_AFTER_SECONDS);

/** Local alias of the Schema tagged error constructor used to declare the command failure. */
const taggedError = Schema.TaggedError;

export class CommandFailed extends taggedError<CommandFailed, { readonly brand: unique symbol }>()(
  "CommandFailed",
  { message: Schema.String },
) {}

/**
 * A program to spawn with its arguments, and optionally its environment, working directory and kill
 * grace period.
 */
export interface Command {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly forceKillAfter?: Duration.Input;
}

/**
 * Effect that runs a child process and can fail when it exits badly or the platform cannot spawn
 * it.
 * @internal
 */
export type Spawned<Success> = Effect.Effect<
  Success,
  CommandFailed | PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
>;

/** Builds the error for a command that exited unsuccessfully, naming the command line. */
const failed = ({ command, args }: Command): CommandFailed =>
  CommandFailed.make({ message: `${command} ${Arr.join(args, " ")} failed` });

/** Runs a command with its output passed through to the terminal and yields its exit code. */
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

/** Runs a command and tells whether it exited with success. */
const succeedsWith = (command: Command): Spawned<boolean> =>
  exitCodeOf(command).pipe(Effect.map((code) => code === SUCCESS));

/** Runs a command and fails unless it exits with success. */
const mustSucceedWith = (command: Command): Spawned<void> =>
  succeedsWith(command).pipe(
    Effect.filterOrFail(
      (passed) => passed,
      () => failed(command),
    ),
    Effect.asVoid,
  );

/**
 * Runs a command inside a scope, reading its standard output while it runs and yielding that text
 * with the exit code.
 */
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
    [handle.stdout.pipe(Stream.decodeText(), Stream.mkString), handle.exitCode],
    { concurrency: "unbounded" },
  );
  return { output, code };
});

/** Runs a command and yields its trimmed standard output, failing when it exits unsuccessfully. */
const outputWith = (command: Command): Spawned<string> =>
  collected(command).pipe(
    Effect.scoped,
    Effect.filterOrFail(
      ({ code }) => code === SUCCESS,
      () => failed(command),
    ),
    Effect.map(({ output }) => Str.trim(output)),
  );

/** Result of a command whose output was kept: whether it succeeded and what it printed. */
export interface Captured {
  readonly valid: boolean;
  readonly output: string;
}

/** A command along with which of its streams to keep, both combined or standard output alone. */
export type CapturedCommand = Command & Readonly<{ output?: "all" | "stdout" }>;

/**
 * Runs a command and keeps its printed text together with whether it succeeded, without failing on
 * a bad exit.
 */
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
      [handle[output].pipe(Stream.decodeText(), Stream.mkString), handle.exitCode],
      { concurrency: "unbounded" },
    );
    return { valid: code === SUCCESS, output: text };
  }).pipe(Effect.scoped);

/**
 * Public entry for running a command and keeping its output and success.
 * @internal
 */
export const captured = capturedWith;

/**
 * Public entry for checking whether a command exits with success.
 * @internal
 */
export const succeeds = succeedsWith;

/**
 * Public entry for running a command that has to exit with success.
 * @internal
 */
export const mustSucceed = mustSucceedWith;

/**
 * Runs a command to completion and yields its standard output and exit code without judging them.
 */
const finishedWith = (command: Command): Spawned<Readonly<{ output: string; code: number }>> =>
  Effect.scoped(collected(command));

/**
 * Public entry for reading the trimmed standard output of a command that has to succeed.
 * @internal
 */
export const outputOf = outputWith;

/**
 * Public entry for running a command and getting its output and exit code whatever they are.
 * @internal
 */
export const finished = finishedWith;
