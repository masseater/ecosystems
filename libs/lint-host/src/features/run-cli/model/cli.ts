import { runMain } from "@effect/platform-node/NodeRuntime";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Function as Fn,
  Layer,
  Option,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";
import type { PlatformError } from "effect/PlatformError";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { resolveConfigFromFile } from "vite-plus";

import { NotUtf8Error } from "#/shared/lib/fail.ts";
import type { FailWith } from "#/shared/lib/fail.ts";

const CONFIG_FILES = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];
const FAILED = 1;
const DATA_FIRST_ARITY = 2;
const STRICT_UTF8 = new TextDecoder("utf-8", { fatal: true });

export interface Reported {
  readonly severity: string;
}

export interface LintCall<Config, Failure> {
  readonly root: string;
  readonly files: readonly string[];
  readonly projectFiles: readonly string[];
  readonly config: Config;
  readonly read: (file: string) => Effect.Effect<string, Failure | NotUtf8Error>;
}

export interface PathspecRequest<Config> {
  readonly config: Config;
  readonly patterns?: readonly string[];
}

export interface SectionSource<Config, Failure> {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly section: (config: unknown) => Config;
  readonly failWith: FailWith<Failure>;
}

export interface Cli<Config, Found extends Reported, Failure> extends SectionSource<
  Config,
  Failure
> {
  readonly pathspecs: (request: PathspecRequest<Config>) => readonly string[];
  readonly lint: (call: LintCall<Config, Failure>) => Effect.Effect<readonly Found[], Failure>;
  readonly format: (found: Found) => string;
}

export interface ToolParameter {
  readonly name: string;
  readonly description: string;
}

export interface ToolInput {
  readonly flags: ReadonlySet<string>;
  readonly args: readonly string[];
}

export interface ToolCall<Config> {
  readonly root: string;
  readonly config: Config;
  readonly input: ToolInput;
}

export interface Tool<Config, Found, Failure> extends SectionSource<Config, Failure> {
  readonly flags: readonly ToolParameter[];
  readonly argument: ToolParameter;
  readonly scan: (call: ToolCall<Config>) => Effect.Effect<readonly Found[], Failure>;
  readonly format: (found: Found) => string;
}

type CliServices = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner;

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
          try: () => resolveConfigFromFile(file),
          catch: source.failWith(`could not load ${file}`),
        }),
    });
    return source.section(loaded);
  }).pipe(Effect.withSpan(`${source.name}.config`));

/** @internal */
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

const requestOf = <Config>(config: Config, patterns: readonly string[]): PathspecRequest<Config> =>
  Arr.match(patterns, {
    onEmpty: () => ({ config }),
    onNonEmpty: (given) => ({ config, patterns: given }),
  });

const hasError = (found: readonly Reported[]): boolean =>
  pipe(
    found,
    Arr.some(({ severity }) => severity === "error"),
  );

const failWhen = (failed: boolean): Effect.Effect<void> =>
  Effect.when(
    Effect.sync(() => {
      process.exitCode = FAILED;
    }),
    Effect.succeed(failed),
  ).pipe(Effect.asVoid);

const printAll = <Found>(
  found: readonly Found[],
  format: (found: Found) => string,
): Effect.Effect<void> =>
  Arr.match(found, {
    onEmpty: () => Effect.void,
    onNonEmpty: (all) => Console.log(pipe(all, Arr.map(format), Arr.join("\n"))),
  });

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

const mainOf = <Config, Found extends Reported, Failure>(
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

const runTraced = <Failure>(
  name: string,
  program: Effect.Effect<void, Failure, CliServices | Command.Environment>,
): void => {
  const services = Otlp.layerFromConfig({ resource: { serviceName: name } }).pipe(
    Layer.provide(OtlpSerialization.layerJson),
    Layer.provide(FetchHttpClient.layer),
    Layer.provideMerge(nodeServices),
  );
  runMain(program.pipe(Effect.provide(services)));
};

const variadicOf = ({ name, description }: ToolParameter): Argument.Argument<readonly string[]> =>
  Argument.String(name).pipe(Argument.withDescription(description), Argument.variadic());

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

const setFlags = (values: Readonly<Record<string, boolean>>): ReadonlySet<string> =>
  new Set(pipe(values, Rec.filter(Fn.identity), Rec.keys));

export const runTool = <Config, Found, Failure>(tool: Tool<Config, Found, Failure>): void => {
  const command = Command.make(
    tool.name,
    { args: variadicOf(tool.argument), flags: flagsOf(tool.flags) },
    ({ args, flags }) => toolMainOf(tool)({ args, flags: setFlags(flags) }),
  ).pipe(Command.withDescription(tool.description));
  runTraced(tool.name, Command.run(command, { version: tool.version }));
};

const pathspecArgument = (): Argument.Argument<readonly string[]> =>
  variadicOf({
    name: "pathspec",
    description: "Git pathspecs of the files to lint, in place of the configured ones",
  });

export const runCli = <Config, Found extends Reported, Failure>(
  cli: Cli<Config, Found, Failure>,
): void => {
  const command = Command.make(cli.name, { pathspecs: pathspecArgument() }, ({ pathspecs }) =>
    mainOf(cli, pathspecs),
  ).pipe(Command.withDescription(cli.description));
  runTraced(cli.name, Command.run(command, { version: cli.version }));
};
