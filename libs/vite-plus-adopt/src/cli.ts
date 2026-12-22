import { Effect, Option, Path } from "effect";
import { Command, Flag } from "effect/cli";

import { lintMessageFile, lintMessageText, stagedSecrets } from "./hooks.ts";
import { prePush } from "./pre-push.ts";
import { prepare } from "./prepare.ts";
import { runAllChecks } from "./run-checks.ts";

/** @hime5 vite-plus-adopt.cli.hook-input */
interface HookInput {
  readonly prepare: boolean;
  readonly staged: boolean;
  readonly prePush: boolean;
  readonly commitMsg: Option.Option<string>;
  readonly message: Option.Option<string>;
}

type Hook = typeof runAllChecks;

const switched = (on: boolean, hook: Hook): Option.Option<Hook> =>
  Option.liftPredicate(hook, () => on);

const hookOf = (input: HookInput): Hook =>
  Option.firstSomeOf([
    switched(input.prepare, prepare),
    switched(input.staged, stagedSecrets),
    switched(input.prePush, prePush),
    input.commitMsg.pipe(Option.map(lintMessageFile)),
    input.message.pipe(Option.map(lintMessageText)),
  ]).pipe(Option.getOrElse((): Hook => runAllChecks));

const inRepository = Effect.fn(function* inRepository(hook: Hook) {
  const path = yield* Path.Path;
  return yield* hook(path.resolve("."));
});

/**
 * @hime5 vite-plus-adopt.cli.command
 * @internal
 */
export const command = Command.make(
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
).pipe(Command.withDescription("Runs every check configured in vite.config.ts"));
