import { layer as nodeServicesLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { resolvedViteConfigIn } from "@r_masseater/node-repo/vite-config";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Record as Rec,
  Sink,
  Stream,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect/PlatformError";
import { ChildProcessSpawner } from "effect/process";
import type { ChildProcess } from "effect/process";
import { expect } from "vite-plus/test";

import { lintMain, readSection } from "./cli.ts";
import type { Cli, Reported } from "./cli.ts";

/** @hime5 lint-host.test.cli.failed */
interface Failed {
  readonly message: string;
}

/** @hime5 lint-host.test.cli.recorded-lint-call */
interface RecordedLintCall {
  readonly files: readonly string[];
  readonly projectFiles: readonly string[];
}

/** @hime5 lint-host.test.cli.lint-main-options */
interface LintMainOptions {
  readonly needsProjectFiles?: boolean;
}

/** @hime5 lint-host.test.cli.lint-main-outcome */
interface LintMainOutcome {
  readonly spawned: readonly (readonly string[])[];
  readonly calls: readonly RecordedLintCall[];
}

/** @hime5 lint-host.test.cli.success-exit-code */
const SUCCESS_EXIT_CODE = 0;

/** @hime5 lint-host.test.cli.stub-process-id */
const STUB_PROCESS_ID = 1;

/** @hime5 lint-host.test.cli.utf8-encoder */
const UTF8_ENCODER = new TextEncoder();

/** @hime5 lint-host.test.cli.pathspec-delimiter */
const PATHSPEC_DELIMITER = "--";

const isStandardCommand = Predicate.isTagged("StandardCommand");

const bytesOf = (text: string): Stream.Stream<Uint8Array> => {
  if (Str.isEmpty(text)) {
    return Stream.empty;
  }
  return Stream.make(UTF8_ENCODER.encode(text));
};

const okHandle = (stdout: string): ChildProcessSpawner.ChildProcessHandle => {
  const exitCode = ChildProcessSpawner.ExitCode(SUCCESS_EXIT_CODE);
  const reref: ChildProcessSpawner.Reref = Effect.void;
  return ChildProcessSpawner.makeHandle({
    pid: ChildProcessSpawner.ProcessId(STUB_PROCESS_ID),
    exitCode: Effect.succeed(exitCode),
    exitStatus: Effect.succeed({ _tag: "Exited", code: exitCode }),
    isRunning: Effect.succeed(false),
    kill: () => Effect.void,
    stdin: Sink.drain,
    stdout: bytesOf(stdout),
    stderr: Stream.empty,
    all: bytesOf(stdout),
    getInputFd: () => Sink.drain,
    getOutputFd: () => Stream.empty,
    unref: Effect.succeed(reref),
  });
};

const argsOf = (command: ChildProcess.Command): readonly string[] => {
  if (!isStandardCommand(command)) {
    return [];
  }
  return pipe(
    command.args,
    Arr.filter((word): word is string => Predicate.isString(word)),
  );
};

const isFullRepositoryListing = (args: readonly string[]): boolean =>
  Option.exists(Arr.last(args), (tail) => tail === PATHSPEC_DELIMITER);

const listingOutputFor = (args: readonly string[]): string => {
  if (isFullRepositoryListing(args)) {
    return "README.md\0src/index.ts\0";
  }
  return "README.md\0";
};

/** @hime5 lint-host.test.cli.sample-source */
const source = {
  name: "sample",
  version: "0.0.0",
  description: "Reads the sample section",
  section: (config: unknown): string =>
    pipe(
      Option.liftPredicate(config, Predicate.hasProperty("sample")),
      Option.map((value) => value.sample),
      Option.filter(Predicate.isString),
      Option.getOrElse(() => "missing"),
    ),
  failWith: (message: string) => (): Failed => ({ message }),
};

const sectionIn = Effect.fn("sectionIn")(function* sectionIn(
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "lint-host-" });
  yield* Effect.forEach(
    Rec.toEntries(files),
    ([name, text]) => fileSystem.writeFileString(path.join(root, name), text),
    { concurrency: 1, discard: true },
  );
  return yield* readSection(source, root);
});

/** @hime5 lint-host.test.cli.empty-file-system */
const emptyFileSystem = FileSystem.makeNoop({ exists: () => Effect.succeed(false) });

const runLintMainWith = (
  options: LintMainOptions = {},
): Effect.Effect<LintMainOutcome, Failed | PlatformError, Path.Path> =>
  Effect.gen(function* runLintMain() {
    const spawned: (readonly string[])[] = [];
    const calls: RecordedLintCall[] = [];
    const spawner = ChildProcessSpawner.make((command) => {
      const args = argsOf(command);
      spawned.push(args);
      return Effect.succeed(okHandle(listingOutputFor(args)));
    });
    const cli: Cli<string, Reported, Failed> = {
      ...source,
      pathspecs: () => ["*.md"],
      ...options,
      lint: ({ files, projectFiles }) =>
        Effect.sync(() => {
          calls.push({ files, projectFiles });
          return [];
        }),
      format: ({ severity }) => severity,
    };
    yield* lintMain(cli, []).pipe(
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
      Effect.provideService(FileSystem.FileSystem, emptyFileSystem),
    );
    return { spawned, calls };
  });

/** @hime5 lint-host.test.cli.reads-typescript */
const readsTypeScript = Effect.gen(function* readsTypeScript() {
  const section = yield* sectionIn({
    "vite.config.ts": "export default { sample: 'ts' };\n",
  });

  expect(section).toBe("ts");
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.reads-javascript */
const readsJavaScript = Effect.gen(function* readsJavaScript() {
  const section = yield* sectionIn({ "vite.config.mjs": "export default { sample: 'mjs' };\n" });

  expect(section).toBe("mjs");
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.prefers-typescript */
const prefersTypeScript = Effect.gen(function* prefersTypeScript() {
  const section = yield* sectionIn({
    "vite.config.ts": "export default { sample: 'ts' };\n",
    "vite.config.js": "export default { sample: 'js' };\n",
  });

  expect(section).toBe("ts");
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.passes-empty-config */
const passesEmptyConfig = Effect.gen(function* passesEmptyConfig() {
  const section = yield* sectionIn({});

  expect(section).toBe("missing");
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.fails-on-broken-config */
const failsOnBrokenConfig = Effect.gen(function* failsOnBrokenConfig() {
  const { message } = yield* Effect.flip(sectionIn({ "vite.config.ts": "export default {;\n" }));

  expect(message).toMatch(/^could not load .*vite\.config\.ts$/u);
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.shares-process-cache */
const sharesSharedViteConfigCache = Effect.gen(function* sharesSharedViteConfigCache() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "lint-host-cache-" });
  yield* fileSystem.writeFileString(
    path.join(root, "vite.config.ts"),
    "export default { sample: { marker: {} } };\n",
  );
  const rawSource = {
    ...source,
    section: (config: unknown): unknown => config,
  };
  const fromReadSection = yield* readSection(rawSource, root);
  const fromShared = yield* resolvedViteConfigIn(root).pipe(
    Effect.orDie,
    Effect.map(Option.getOrThrow),
  );

  expect(fromReadSection).toBe(fromShared);
}).pipe(Effect.scoped);

/** @hime5 lint-host.test.cli.skips-project-files-by-default */
const skipsProjectFilesByDefault = Effect.gen(function* skipsProjectFilesByDefault() {
  const omitted = yield* runLintMainWith();
  const disabled = yield* runLintMainWith({ needsProjectFiles: false });

  expect(omitted.spawned).toStrictEqual([
    ["ls-files", "-co", "--exclude-standard", "-z", "--", "*.md"],
  ]);
  expect(omitted.calls).toStrictEqual([{ files: ["README.md"], projectFiles: [] }]);
  expect(disabled.spawned).toStrictEqual([
    ["ls-files", "-co", "--exclude-standard", "-z", "--", "*.md"],
  ]);
  expect(disabled.calls).toStrictEqual([{ files: ["README.md"], projectFiles: [] }]);
});

/** @hime5 lint-host.test.cli.lists-project-files-when-requested */
const listsProjectFilesWhenRequested = Effect.gen(function* listsProjectFilesWhenRequested() {
  const enabled = yield* runLintMainWith({ needsProjectFiles: true });

  expect(enabled.spawned).toStrictEqual([
    ["ls-files", "-co", "--exclude-standard", "-z", "--", "*.md"],
    ["ls-files", "-co", "--exclude-standard", "-z", "--"],
  ]);
  expect(enabled.calls).toStrictEqual([
    { files: ["README.md"], projectFiles: ["README.md", "src/index.ts"] },
  ]);
});

layer(nodeServicesLayer)("readSection", (it) => {
  it.effect("reads its section from vite.config.ts", () => readsTypeScript);

  it.effect("reads vite.config.mjs without a TypeScript config", () => readsJavaScript);

  it.effect("prefers vite.config.ts over JavaScript configs", () => prefersTypeScript);

  it.effect("hands an empty config to the section without a file", () => passesEmptyConfig);

  it.effect("fails through failWith when the config cannot load", () => failsOnBrokenConfig);

  it.effect(
    "shares resolvedViteConfigIn cache with @r_masseater/node-repo",
    () => sharesSharedViteConfigCache,
  );
});

layer(nodeServicesLayer)("lintMain", (it) => {
  it.effect(
    "skips the second full-repository git ls-files call unless needsProjectFiles is true",
    () => skipsProjectFilesByDefault,
  );

  it.effect(
    "runs the full-repository git ls-files call when needsProjectFiles is true",
    () => listsProjectFilesWhenRequested,
  );
});
