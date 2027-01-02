import { constants } from "node:os";
import { stripVTControlCharacters } from "node:util";

import {
  Array as Arr,
  Duration,
  Effect,
  Match,
  Option,
  Stream,
  String as Str,
  Struct,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";

import { CommandFailed } from "./command-failed.ts";

/** @hime5 node-repo.process.run.success */
const SUCCESS = 0;

/** @hime5 node-repo.process.run.not-executable */
const NOT_EXECUTABLE = 126;

/** @hime5 node-repo.process.run.not-found */
const NOT_FOUND = 127;

/** @hime5 node-repo.process.run.signal-base */
const SIGNAL_BASE = 128;

/** @hime5 node-repo.process.run.no-signal */
const NO_SIGNAL = 0;

/** @hime5 node-repo.process.run.force-kill-after */
const FORCE_KILL_AFTER = Duration.fromInputUnsafe("10 seconds");

/** @hime5 node-repo.process.run.trailing-newlines */
const TRAILING_NEWLINES = /[\r\n]+$/u;

/** @hime5 node-repo.process.run.options */
interface RunOptions {
  readonly show?: boolean | undefined;
  readonly cwd?: string | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
}

/** @hime5 node-repo.process.run.exit-status */
type ExitStatus = Effect.Success<ChildProcessSpawner.ChildProcessHandle["exitStatus"]>;

/** @hime5 node-repo.process.run.signal-numbers */
const signalNumbers: Readonly<Partial<Record<string, number>>> = constants.signals;

const codeOf = Match.type<ExitStatus>().pipe(
  Match.tagsExhaustive({
    Exited: ({ code }) => Number(code),
    Signaled: ({ signal }) => SIGNAL_BASE + (signalNumbers[signal] ?? NO_SIGNAL),
  }),
);

const shownTo =
  (terminal: NodeJS.WriteStream) =>
  (chunk: Uint8Array): Effect.Effect<void> =>
    Effect.sync(() => {
      terminal.write(chunk);
    });

const textOf = (
  bytes: ChildProcessSpawner.ChildProcessHandle["stdout"],
  terminal: Option.Option<NodeJS.WriteStream>,
): Effect.Effect<string, PlatformError.PlatformError> =>
  pipe(
    terminal,
    Option.match({
      onNone: () => bytes,
      onSome: (shown) => bytes.pipe(Stream.tap(shownTo(shown))),
    }),
    Stream.decodeText,
    Stream.mkString,
    Effect.map(stripVTControlCharacters),
    Effect.map(Str.replace(TRAILING_NEWLINES, "")),
  );

const failureMessage = (command: string, code: number, printed: string): string =>
  pipe(
    [`${command} failed with exit code ${String(code)}`, printed],
    Arr.filter(Str.isNonEmpty),
    Arr.join("\n"),
  );

const unstartedCode = ({ reason }: PlatformError.PlatformError): number =>
  Match.value(reason).pipe(
    Match.tag("NotFound", () => NOT_FOUND),
    Match.orElse(() => NOT_EXECUTABLE),
  );

const unstarted =
  (command: string) =>
  (error: PlatformError.PlatformError): Effect.Effect<never, CommandFailed> => {
    const code = unstartedCode(error);
    return CommandFailed.make({
      command,
      code,
      output: "",
      message: failureMessage(command, code, error.message),
    });
  };

const unlessShown = (printed: string, show: boolean): string => {
  if (show) {
    return "";
  }
  return printed;
};

/** @hime5 node-repo.process.run.request */
interface Request {
  readonly command: string;
  readonly program: string;
  readonly args: readonly string[];
  readonly options: RunOptions;
}

const printedBy = (
  { stdout, stderr, exitStatus }: ChildProcessSpawner.ChildProcessHandle,
  show: boolean,
): Effect.Effect<readonly [string, string, ExitStatus], PlatformError.PlatformError> => {
  const shown = Option.liftPredicate(process, () => show);
  const toStdout = pipe(shown, Option.map(Struct.get("stdout")));
  const toStderr = pipe(shown, Option.map(Struct.get("stderr")));
  return Effect.all([textOf(stdout, toStdout), textOf(stderr, toStderr), exitStatus], {
    concurrency: "unbounded",
  });
};

const ran = Effect.fn(function* ran({
  command,
  program,
  args,
  options: { show = false, cwd, env },
}: Request) {
  const handle = yield* ChildProcess.make(program, args, {
    cwd,
    env,
    extendEnv: true,
    stdin: "ignore",
    detached: false,
    forceKillAfter: FORCE_KILL_AFTER,
  });
  const [stdout, stderr, status] = yield* printedBy(handle, show);
  const code = codeOf(status);
  if (code === SUCCESS) {
    return stdout;
  }
  const printed = pipe([stdout, stderr], Arr.filter(Str.isNonEmpty), Arr.join("\n"));
  return yield* CommandFailed.make({
    command,
    code,
    output: stdout,
    message: failureMessage(command, code, unlessShown(printed, show)),
  });
}, Effect.scoped);

/** @stability experimental */
export const run = (
  program: string,
  args: readonly string[] = [],
  options: RunOptions = {},
): Effect.Effect<string, CommandFailed, ChildProcessSpawner.ChildProcessSpawner> => {
  const command = Arr.join([program, ...args], " ");
  return ran({ command, program, args, options }).pipe(
    Effect.catchTag("PlatformError", unstarted(command)),
  );
};
