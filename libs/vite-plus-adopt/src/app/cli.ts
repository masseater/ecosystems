import { runMain } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/vite-plus-adopt/package.json" with { type: "json" };
import { Effect, Option, Path } from "effect";
import { Command, Flag } from "effect/cli";

import { checkPushedRefs } from "#/features/check-pushed-refs/index.ts";
import { runCi } from "#/features/sync-ci/index.ts";
import type { CommandEffect } from "#/shared/lib/command.ts";

import { lintMessageFile, lintMessageText, stagedSecrets } from "./hooks.ts";
import { prepare } from "./prepare.ts";
import { runAllChecks } from "./run-checks.ts";

interface HookInput {
  readonly prepare: boolean;
  readonly staged: boolean;
  readonly prePush: boolean;
  readonly commitMsg: Option.Option<string>;
  readonly message: Option.Option<string>;
}

type Hook = (root: string) => CommandEffect;

const switched = (on: boolean, hook: Hook): Option.Option<Hook> =>
  Option.liftPredicate(hook, () => on);

const hookOf = (input: HookInput): Hook =>
  Option.firstSomeOf([
    switched(input.prepare, prepare),
    switched(input.staged, stagedSecrets),
    switched(input.prePush, checkPushedRefs),
    input.commitMsg.pipe(Option.map(lintMessageFile)),
    input.message.pipe(Option.map(lintMessageText)),
  ]).pipe(Option.getOrElse((): Hook => runAllChecks));

const inRepository = Effect.fn("inRepository")(function* inRepository(hook: Hook) {
  const path = yield* Path.Path;
  return yield* hook(path.resolve("."));
});

const ci = Command.make("ci", {}, () => inRepository(runCi)).pipe(
  Command.withDescription(
    "Puts the shared setup action into every job and workflow that runs vp, and drops the hand-written Actions caches",
  ),
);

const vpa = Command.make(
  "vpa",
  {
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
  (input) => inRepository(hookOf(input)),
).pipe(
  Command.withDescription("Runs every check configured in vite.config.ts"),
  Command.withSubcommands([ci]),
);

runMain("vpa")(Command.run(vpa, { version: manifest.version }));
