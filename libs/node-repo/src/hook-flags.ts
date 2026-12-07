import { Flag } from "effect/cli";

/**
 * Command-line flags that select which git hook or prepare step the command runs.
 * @internal
 * @hime5 node-repo.hook-flags.hook-flags
 */
export const hookFlags = {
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
};
