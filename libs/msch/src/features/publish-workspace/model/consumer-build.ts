import { finished, mustSucceed, outputOf } from "@r_masseater/node-repo/github-workflow";
import {
  Array as Arr,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { Base64 } from "effect/encoding";

import type { Tarballs } from "./compat-workspace.ts";
import type { Consumer } from "./consumer-repositories.ts";

/**
 * pnpm hook file written into a consumer clone to redirect its dependencies.
 * @hime5 msch.consumer-build.pnpmfile
 */
const PNPMFILE = ".pnpmfile.cjs";

/**
 * Task a consumer repository must pass with the new build.
 * @hime5 msch.consumer-build.task
 */
const TASK = "msch";

/**
 * Exit code of a command that succeeded.
 * @hime5 msch.consumer-build.success
 */
const SUCCESS = 0;

/**
 * Environment variable through which the override map reaches the pnpm hook.
 * @hime5 msch.consumer-build.overrides-env
 */
const OVERRIDES_ENV = "MSCH_CONSUMER_OVERRIDES";

/**
 * Dist tag used to install the versions already on npm for the baseline run.
 * @hime5 msch.consumer-build.published
 */
const PUBLISHED = "latest";

/**
 * Shape of the JSON task listing a consumer prints, used to see whether it defines the msch task.
 */
const TaskGraph = Schema.Struct({ tasks: Schema.Record(Schema.String, Schema.Unknown) }).pipe(
  Schema.fromJsonString,
);

/**
 * JSON shape of the dependency overrides and native optional dependencies passed to the pnpm hook.
 */
const Overridden = Schema.Struct({
  overrides: Schema.Record(Schema.String, Schema.String),
  natives: Schema.Record(Schema.String, Schema.Array(Schema.String)),
}).pipe(Schema.fromJsonString);

/**
 * Dependency overrides and native packages that a consumer install is redirected to.
 * @internal
 */
export type Overrides = typeof Overridden.Type;

/**
 * A local build to try in consumers: its packed tarballs and the native packages each one pulls in.
 * @internal
 */
export interface Build {
  readonly tarballs: Tarballs;
  readonly natives: Readonly<Record<string, readonly string[]>>;
}

/**
 * Points every built package at its local tarball, including the native packages.
 * @internal
 */
export const newBuildOverrides = ({ tarballs, natives }: Build): Overrides => ({
  overrides: pipe(
    tarballs,
    Rec.map((file) => `file:${file}`),
  ),
  natives,
});

/**
 * Points the native packages at their npm release, giving the baseline to compare a failure with.
 * @internal
 */
export const publishedOverrides = ({ natives }: Build): Overrides => ({
  overrides: pipe(
    natives,
    Rec.map(() => PUBLISHED),
  ),
  natives: {},
});

/**
 * Script of the pnpm hook that merges the overrides into config and adds native optional
 * dependencies.
 * @internal
 * @hime5 msch.consumer-build.pnpmfile-source
 */
export const PNPMFILE_SOURCE = Arr.join(
  [
    `const { overrides, natives } = JSON.parse(process.env.${OVERRIDES_ENV});`,
    "module.exports = {",
    "  hooks: {",
    "    updateConfig(config) {",
    "      return { ...config, overrides: { ...config.overrides, ...overrides } };",
    "    },",
    "    readPackage(manifest) {",
    "      for (const name of natives[manifest.name] || []) {",
    "        manifest.optionalDependencies = { ...manifest.optionalDependencies, [name]: overrides[name] };",
    "      }",
    "      return manifest;",
    "    },",
    "  },",
    "};",
    "",
  ],
  "\n",
);

/**
 * Repository to clone, where to put it and the token to authenticate with, if any.
 * @internal
 */
export interface Clone {
  readonly fullName: string;
  readonly directory: string;
  readonly token: Option.Option<string>;
}

/** Git config entry that sends the token as basic authorization to GitHub. */
const headerOf = (token: string): string =>
  `http.https://github.com/.extraheader=Authorization: basic ${Base64.encode(`x-access-token:${token}`)}`;

/**
 * Git arguments for a shallow quiet clone of a consumer, authenticated when a token is given.
 * @internal
 */
export const cloneArguments = ({ fullName, directory, token }: Clone): readonly string[] => [
  ...Option.match(token, {
    onNone: (): readonly string[] => [],
    onSome: (value): readonly string[] => ["-c", headerOf(value)],
  }),
  "clone",
  "--depth",
  "1",
  "--quiet",
  `https://github.com/${fullName}.git`,
  directory,
];

/** Snapshot of a working tree's status and diff, used to notice files a task rewrote. */
const stateOf = Effect.fn("consumers.state")(function* stateOf(directory: string) {
  const status = yield* outputOf({
    command: "git",
    args: ["status", "--porcelain=v1", "--untracked-files=all"],
    cwd: directory,
  });
  const diff = yield* outputOf({ command: "git", args: ["diff"], cwd: directory });
  return `${status}\n${diff}`;
});

/**
 * How many trailing lines of a failed command's output go into the report.
 * @hime5 msch.consumer-build.reported-lines
 */
const REPORTED_LINES = 40;

/** Last lines of command output, kept short enough to report. */
const tailOf = (output: string): string =>
  pipe(Str.split("\n")(output), Arr.takeRight(REPORTED_LINES), Arr.join("\n"));

/** Whether a consumer defines the msch task, or why listing its tasks failed. */
const listingOf = Effect.fn("consumers.listing")(function* listingOf(directory: string) {
  const { code, output } = yield* finished({
    command: "vp",
    args: ["run", "--json"],
    cwd: directory,
  });
  if (code !== SUCCESS) {
    return Result.fail(`vp run --json exited with ${String(code)}:\n${tailOf(output)}`);
  }
  const { tasks } = yield* Schema.decodeEffect(TaskGraph)(output);
  return Result.succeed(Rec.has(tasks, TASK));
});

/** Runs the msch task uncached and explains a failure or any file it rewrote. */
const taskReason = Effect.fn("consumers.task")(function* taskReason(directory: string) {
  const before = yield* stateOf(directory);
  const { code, output } = yield* finished({
    command: "vp",
    args: ["run", "--no-cache", TASK],
    cwd: directory,
  });
  const after = yield* stateOf(directory);
  if (code !== SUCCESS) {
    return Option.some(`vp run ${TASK} exited with ${String(code)}:\n${tailOf(output)}`);
  }
  return Option.liftPredicate(after, (state) => state !== before).pipe(
    Option.map((state) => `vp run ${TASK} rewrote files:\n${state}`),
  );
});

/** Reason a consumer is broken, or none when it lacks the task or passes it. */
const brokenReason = Effect.fn("consumers.reason")(function* brokenReason(directory: string) {
  const listing = yield* listingOf(directory);
  if (Result.isFailure(listing)) {
    return Option.some(listing.failure);
  }
  if (!listing.success) {
    return Option.none<string>();
  }
  return yield* taskReason(directory);
});

/** Installs a consumer with a flag and environment, describing the failure if it exits nonzero. */
const installFailure = Effect.fn("consumers.install")(function* installFailure(
  directory: string,
  options: Readonly<{ flag: string; env: Readonly<Record<string, string>> }>,
) {
  const { code, output } = yield* finished({
    command: "vp",
    args: ["install", options.flag],
    cwd: directory,
    env: options.env,
  });
  return Option.liftPredicate(code, (exit) => exit !== SUCCESS).pipe(
    Option.map(
      (exit) => `vp install ${options.flag} exited with ${String(exit)}:\n${tailOf(output)}`,
    ),
  );
});

/** Keeps an install failure, otherwise goes on to check the msch task. */
const thenTask = Effect.fn("consumers.thenTask")(function* thenTask(
  directory: string,
  failed: Option.Option<string>,
) {
  if (Option.isSome(failed)) {
    return failed;
  }
  return yield* brokenReason(directory);
});

/**
 * Installs a consumer through the temporary pnpm hook with the given overrides, then restores the
 * tree.
 */
const installWith = Effect.fn("consumers.installWith")(function* installWith(
  directory: string,
  overrides: Overrides,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const pnpmfile = path.join(directory, PNPMFILE);
  const encoded = yield* Schema.encodeEffect(Overridden)(overrides);
  yield* fileSystem.writeFileString(pnpmfile, PNPMFILE_SOURCE);
  const failed = yield* installFailure(directory, {
    flag: "--no-frozen-lockfile",
    env: { [OVERRIDES_ENV]: encoded },
  });
  yield* fileSystem.remove(pnpmfile);
  yield* mustSucceed({ command: "git", args: ["checkout", "--", "."], cwd: directory });
  return failed;
});

/**
 * Cleans the consumer, installs it with the overrides and runs its task, giving the reason it
 * broke.
 */
const withOverrides = Effect.fn("consumers.withOverrides")(function* withOverrides(
  directory: string,
  overrides: Overrides,
) {
  yield* mustSucceed({ command: "git", args: ["clean", "-fdq"], cwd: directory });
  const failed = yield* installWith(directory, overrides);
  return yield* thenTask(directory, failed);
});

/**
 * One consumer to check against a build, with the token used to clone it.
 * @internal
 */
export interface Checked {
  readonly consumer: Consumer;
  readonly build: Build;
  readonly token: Option.Option<string>;
}

/** Shallow clones a consumer into a scoped temporary directory. */
const cloned = Effect.fn("consumers.clone")(function* cloned({ consumer, token }: Checked) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const directory = path.join(root, "consumer");
  yield* mustSucceed({
    command: "git",
    args: cloneArguments({ fullName: consumer.fullName, directory, token }),
  });
  return directory;
});

/**
 * Tries the new build and, on failure, the published versions, blaming the build only when the
 * baseline passes.
 */
const verdict = Effect.fn("consumers.verdict")(function* verdict(
  { consumer, build }: Checked,
  directory: string,
) {
  const reason = yield* withOverrides(directory, newBuildOverrides(build));
  if (Option.isNone(reason)) {
    yield* Console.log(`${consumer.fullName}: installs and passes ${TASK} with the new build`);
    return reason;
  }
  const baseline = yield* withOverrides(directory, publishedOverrides(build));
  if (Option.isSome(baseline)) {
    yield* Console.log(
      `${consumer.fullName}: already fails with the versions on npm, skipped:\n${baseline.value}`,
    );
    return Option.none<string>();
  }
  return Option.some(`${consumer.fullName}: ${reason.value}`);
});

/**
 * Checks that one consumer repository still installs and passes its task with the new build.
 * @internal
 */
export const checkConsumer = Effect.fn("consumers.check")(function* checkConsumer(
  checked: Checked,
) {
  const directory = yield* cloned(checked);
  return yield* verdict(checked, directory);
}, Effect.scoped);
