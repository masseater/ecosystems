import { VpToolsError, runVpa } from "@r_masseater/vite-plus-adopt";
import { Array as Arr, Effect, Option, Schema, Stdio, Stream } from "effect";
import { Command, Flag } from "effect/cli";

import { sortProblems } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

import { checkAll } from "./all-checks.ts";
import { jsonFlag } from "./json-flag.ts";
import { failWhenAny, writeJsonProblems, writeProblems } from "./output.ts";

const NO_PROBLEMS = 0;
const ONE_FAILURE = 1;
const NO_CONFIG = "config-missing";
const PREPARE = "prepare";
const STAGED = "staged";
const PRE_PUSH = "pre-push";
const COMMIT_MSG = "commit-msg";
const MESSAGE = "message";
const FLAG_PREFIX = "--";

const writeStderr = Effect.fn("writeStderr")(function* writeStderr(text: string) {
  const stdio = yield* Stdio.Stdio;
  yield* Stream.make(text).pipe(Stream.run(stdio.stderr()), Effect.orDie);
});

const failuresOf = (
  args: readonly string[],
  kind: string,
  message: string,
): Effect.Effect<number, never, Stdio.Stdio> => {
  if (Arr.isReadonlyArrayEmpty(args) && kind === NO_CONFIG) {
    return Effect.succeed(NO_PROBLEMS);
  }
  return writeStderr(`${message}\n`).pipe(Effect.as(ONE_FAILURE));
};

type VpaRun = ReturnType<typeof runVpa>;

const toolChecks = (
  root: string,
  args: readonly string[],
): Effect.Effect<
  number,
  Exclude<Effect.Error<VpaRun>, VpToolsError>,
  Effect.Services<VpaRun> | Stdio.Stdio
> =>
  runVpa(root, args).pipe(
    Effect.as(NO_PROBLEMS),
    Effect.catchIf(Schema.is(VpToolsError), (failure) =>
      failuresOf(args, failure.kind, failure.message),
    ),
  );

const writeJson = Effect.fn("writeJson")(function* writeJson(root: string) {
  const found = yield* checkAll(root);
  return yield* writeJsonProblems(sortProblems(found));
});

const checkEverything = Effect.fn("checkEverything")(function* checkEverything(root: string) {
  const found = yield* checkAll(root);
  const problems = sortProblems(found);
  yield* writeProblems(root)(problems);
  const toolFailures = yield* toolChecks(root, []);
  return yield* failWhenAny(problems.length + toolFailures);
});

interface HookInput {
  readonly json: boolean;
  readonly prepare: boolean;
  readonly staged: boolean;
  readonly prePush: boolean;
  readonly commitMsg: Option.Option<string>;
  readonly message: Option.Option<string>;
}

const switched = (on: boolean, flag: string): readonly string[] => {
  if (on) {
    return [`${FLAG_PREFIX}${flag}`];
  }
  return [];
};

const valued = (value: Option.Option<string>, flag: string): readonly string[] =>
  Option.match(value, {
    onNone: (): readonly string[] => [],
    onSome: (text) => [`${FLAG_PREFIX}${flag}`, text],
  });

const hookArguments = (input: HookInput): readonly string[] => [
  ...switched(input.prepare, PREPARE),
  ...switched(input.staged, STAGED),
  ...switched(input.prePush, PRE_PUSH),
  ...valued(input.commitMsg, COMMIT_MSG),
  ...valued(input.message, MESSAGE),
];

const checks = Effect.fn("checks")(function* checks(input: HookInput) {
  const files = yield* RepositoryFiles;
  const root = files.resolve(".");
  if (input.json) {
    return yield* writeJson(root);
  }
  const args = hookArguments(input);
  if (Arr.isReadonlyArrayNonEmpty(args)) {
    return yield* toolChecks(root, args).pipe(Effect.flatMap(failWhenAny));
  }
  return yield* checkEverything(root);
});

/** @internal */
export const checksCommand = Command.make(
  "msch",
  {
    json: jsonFlag,
    prepare: Flag.Boolean("prepare").pipe(
      Flag.withDescription("Installs the skills and tools in vite.config.ts (prepare)"),
      Flag.withDefault(false),
    ),
    staged: Flag.Boolean("staged").pipe(
      Flag.withDescription("Scans the staged changes for secrets (pre-commit)"),
      Flag.withDefault(false),
    ),
    prePush: Flag.Boolean("pre-push").pipe(
      Flag.withDescription("Refuses to push a ref other than the checked-out commit (pre-push)"),
      Flag.withDefault(false),
    ),
    commitMsg: Flag.String("commit-msg").pipe(
      Flag.withDescription("Lints the commit message in this file (commit-msg)"),
      Flag.optional,
    ),
    message: Flag.String("message").pipe(Flag.withDescription("Lints this message"), Flag.optional),
  },
  checks,
).pipe(Command.withDescription("Runs every check against the repository"));
