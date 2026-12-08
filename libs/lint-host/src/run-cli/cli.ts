import { runMain } from "@r_masseater/node-repo/node-main";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Function as Fn,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import type { PlatformError } from "effect/PlatformError";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { NotUtf8Error } from "#/fail.ts";
import type { FailWith } from "#/fail.ts";

/**
 * Config files a linter reads its section from, in order.
 * @hime5 lint-host.cli.config-files
 */
const CONFIG_FILES = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];

/**
 * Exit code of a run that found errors.
 * @hime5 lint-host.cli.failed
 */
const FAILED = 1;

/**
 * Argument count that marks a call of a dual function as data first.
 * @hime5 lint-host.cli.data-first-arity
 */
const DATA_FIRST_ARITY = 2;

/**
 * Decodes text and fails on invalid UTF-8.
 * @hime5 lint-host.cli.strict-utf8
 */
const STRICT_UTF8 = new TextDecoder("utf-8", { fatal: true });

/** A problem with its severity. */
export interface Reported {
  readonly severity: string;
}

/** What a linter gets for a run: the root, files, config and a way to read files. */
export interface LintCall<Config, Failure> {
  readonly root: string;
  readonly files: readonly string[];
  readonly projectFiles: readonly string[];
  readonly config: Config;
  readonly read: (file: string) => Effect.Effect<string, Failure | NotUtf8Error>;
}

/** The config and the patterns given on the command line. */
export interface PathspecRequest<Config> {
  readonly config: Config;
  readonly patterns?: readonly string[];
}

/** Where a tool reads its settings and how it names itself. */
export interface SectionSource<Config, Failure> {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly section: (config: unknown) => Config;
  readonly failWith: FailWith<Failure>;
}

/** A linter that reads files and reports problems, as its command runs it. */
export interface Cli<Config, Found extends Reported, Failure> extends SectionSource<
  Config,
  Failure
> {
  readonly pathspecs: (request: PathspecRequest<Config>) => readonly string[];
  readonly lint: (call: LintCall<Config, Failure>) => Effect.Effect<readonly Found[], Failure>;
  readonly format: (found: Found) => string;
}

/** A command-line flag or argument with its help text. */
export interface ToolParameter {
  readonly name: string;
  readonly description: string;
}

/** The flags and arguments a tool was run with. */
export interface ToolInput {
  readonly flags: ReadonlySet<string>;
  readonly args: readonly string[];
}

/** What a tool gets for a run: the root, config and input. */
export interface ToolCall<Config> {
  readonly root: string;
  readonly config: Config;
  readonly input: ToolInput;
}

/** A command that is not a linter of files, such as a scanner. */
export interface Tool<Config, Found, Failure> extends SectionSource<Config, Failure> {
  readonly flags: readonly ToolParameter[];
  readonly argument: ToolParameter;
  readonly scan: (call: ToolCall<Config>) => Effect.Effect<readonly Found[], Failure>;
  readonly format: (found: Found) => string;
}

/**
 * Services a linter command needs.
 * @internal
 */
export type CliServices =
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

/** Reads a tool's section of the Vite config in a directory. */
const readSectionIn = <Config, Failure>(
  source: SectionSource<Config, Failure>,
  root: string,
): Effect.Effect<Config, Failure, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* readConfig() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const found = yield* pipe(
      CONFIG_FILES,
      Arr.map((name) => path.join(root, name)),
      Effect.filter((file) => fileSystem.exists(file).pipe(Effect.orElseSucceed(() => false))),
    );
    const loaded = yield* Option.match(Arr.head(found), {
      onNone: () => Effect.succeed<unknown>({}),
      onSome: (file) =>
        Effect.tryPromise({
          try: () => import("vite-plus"),
          catch: source.failWith("could not load vite-plus"),
        }).pipe(
          Effect.flatMap(({ resolveConfigFromFile }) =>
            Effect.tryPromise({
              try: () => resolveConfigFromFile(file),
              catch: source.failWith(`could not load ${file}`),
            }),
          ),
        ),
    });
    return source.section(loaded);
  }).pipe(Effect.withSpan(`${source.name}.config`));

/**
 * Reads a tool's section of the Vite config.
 * @internal
 */
export const readSection: {
  (
    root: string,
  ): <Config, Failure>(
    source: SectionSource<Config, Failure>,
  ) => Effect.Effect<Config, Failure, FileSystem.FileSystem | Path.Path>;
  <Config, Failure>(
    source: SectionSource<Config, Failure>,
    root: string,
  ): Effect.Effect<Config, Failure, FileSystem.FileSystem | Path.Path>;
} = Fn.dual(DATA_FIRST_ARITY, readSectionIn);

/** Lists the tracked files that match pathspecs. */
const trackedFiles = (
  root: string,
  pathspecs: readonly string[],
): Effect.Effect<readonly string[], PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* listFiles() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const output = yield* spawner.string(
      ChildProcess.make(
        "git",
        ["ls-files", "-co", "--exclude-standard", "-z", "--", ...pathspecs],
        { cwd: root },
      ),
    );
    return pipe(Str.split(output, "\0"), Arr.filter(Str.isNonEmpty));
  });

/** Builds the pathspec request, using the given patterns when there are any. */
const requestOf = <Config>(config: Config, patterns: readonly string[]): PathspecRequest<Config> =>
  Arr.match(patterns, {
    onEmpty: () => ({ config }),
    onNonEmpty: (given) => ({ config, patterns: given }),
  });

/** Tells whether any problem is an error. */
const hasError = (found: readonly Reported[]): boolean =>
  pipe(
    found,
    Arr.some(({ severity }) => severity === "error"),
  );

/** Marks the run failed when errors were found. */
const failWhen = (failed: boolean): Effect.Effect<void> =>
  Effect.when(
    Effect.sync(() => {
      process.exitCode = FAILED;
    }),
    Effect.succeed(failed),
  ).pipe(Effect.asVoid);

/** Prints every problem, one per line. */
const printAll = <Found>(
  found: readonly Found[],
  format: (found: Found) => string,
): Effect.Effect<void> =>
  Arr.match(found, {
    onEmpty: () => Effect.void,
    onNonEmpty: (all) => Console.log(pipe(all, Arr.map(format), Arr.join("\n"))),
  });

/** Builds a file reader that refuses files that are not UTF-8. */
const readerIn = <Failure>(
  root: string,
  failWith: FailWith<Failure>,
): Effect.Effect<
  (file: string) => Effect.Effect<string, Failure | NotUtf8Error>,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* reader() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return (file: string): Effect.Effect<string, Failure | NotUtf8Error> =>
      fileSystem.readFile(path.resolve(root, file)).pipe(
        Effect.mapError(failWith(`could not read ${file}`)),
        Effect.flatMap((bytes) =>
          Effect.try({
            try: () => STRICT_UTF8.decode(bytes),
            catch: () => NotUtf8Error.make({ path: file }),
          }),
        ),
      );
  });

/**
 * Lints the configured or given files and prints the problems.
 * @internal
 */
export const lintMain = <Config, Found extends Reported, Failure>(
  cli: Cli<Config, Found, Failure>,
  patterns: readonly string[],
): Effect.Effect<void, Failure | PlatformError, CliServices> =>
  Effect.gen(function* main() {
    const root = process.cwd();
    const config = yield* readSectionIn(cli, root);
    const pathspecs = cli.pathspecs(requestOf(config, patterns));
    const { files, projectFiles } = yield* Effect.all(
      {
        files: trackedFiles(root, pathspecs).pipe(Effect.withSpan(`${cli.name}.files`)),
        projectFiles: trackedFiles(root, []).pipe(Effect.withSpan(`${cli.name}.project`)),
      },
      { concurrency: "unbounded" },
    );
    const read = yield* readerIn(root, cli.failWith);
    const found = yield* cli.lint({ root, files, projectFiles, config, read });
    yield* printAll(found, cli.format);
    yield* failWhen(hasError(found));
  });

/** Runs a tool and prints what it found. */
const toolMainOf =
  <Config, Found, Failure>(tool: Tool<Config, Found, Failure>) =>
  (input: ToolInput): Effect.Effect<void, Failure | PlatformError, CliServices> =>
    Effect.gen(function* main() {
      const root = process.cwd();
      const config = yield* readSectionIn(tool, root);
      const found = yield* tool.scan({ root, config, input });
      yield* printAll(found, tool.format);
      yield* failWhen(Arr.isReadonlyArrayNonEmpty(found));
    });

/** Builds a command argument that takes any number of values. */
const variadicOf = ({ name, description }: ToolParameter): Argument.Argument<readonly string[]> =>
  Argument.String(name).pipe(Argument.withDescription(description), Argument.variadic());

/** Builds the boolean flags of a tool. */
const flagsOf = (flags: readonly ToolParameter[]): Readonly<Record<string, Flag.Flag<boolean>>> =>
  Rec.fromEntries(
    pipe(
      flags,
      Arr.map(({ name, description }) => [
        name,
        Flag.Boolean(name).pipe(Flag.withDescription(description), Flag.withDefault(false)),
      ]),
    ),
  );

/** Lists the flags that were set. */
const setFlags = (values: Readonly<Record<string, boolean>>): ReadonlySet<string> =>
  new Set(pipe(values, Rec.filter(Fn.identity), Rec.keys));

/** Runs a tool as a command. */
export const runTool = <Config, Found, Failure>(tool: Tool<Config, Found, Failure>): void => {
  const command = Command.make(
    tool.name,
    { args: variadicOf(tool.argument), flags: flagsOf(tool.flags) },
    ({ args, flags }) => toolMainOf(tool)({ args, flags: setFlags(flags) }),
  ).pipe(Command.withDescription(tool.description));
  command.pipe(Command.run({ version: tool.version }), runMain(tool.name));
};

/**
 * Builds the argument that takes pathspecs in place of the configured ones.
 * @internal
 */
export const pathspecArgument = (): Argument.Argument<readonly string[]> =>
  variadicOf({
    name: "pathspec",
    description: "Git pathspecs of the files to lint, in place of the configured ones",
  });

/** Runs a linter as a command. */
export const runCli = <Config, Found extends Reported, Failure>(
  cli: Cli<Config, Found, Failure>,
): void => {
  const command = Command.make(cli.name, { pathspecs: pathspecArgument() }, ({ pathspecs }) =>
    lintMain(cli, pathspecs),
  ).pipe(Command.withDescription(cli.description));
  command.pipe(Command.run({ version: cli.version }), runMain(cli.name));
};
