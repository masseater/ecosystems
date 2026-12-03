import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { CommandEffect } from "#/shared/lib/command.ts";
import { checksFailed } from "#/shared/lib/errors.ts";

const SUCCESS = 0;
const REMOTE = "origin";
const DETACHED = "HEAD";
const FALLBACK_BASE = "main";
const DEFAULT_BRANCH = /^ref: refs\/heads\/(?<branch>\S+)\s+HEAD$/mu;

type Git = Effect.Effect<
  number,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
>;

const git = (root: string, args: readonly string[]): Git =>
  ChildProcessSpawner.ChildProcessSpawner.pipe(
    Effect.flatMap((spawner) =>
      spawner.exitCode(ChildProcess.make("git", args, { cwd: root, stdout: "ignore" })),
    ),
  );

const gitText = (
  root: string,
  args: readonly string[],
): Effect.Effect<Option.Option<string>, never, ChildProcessSpawner.ChildProcessSpawner> =>
  ChildProcessSpawner.ChildProcessSpawner.pipe(
    Effect.flatMap((spawner) => spawner.string(ChildProcess.make("git", args, { cwd: root }))),
    Effect.map((text) => Option.some(Str.trim(text))),
    Effect.orElseSucceed(() => Option.none<string>()),
  );

/** @internal */
export const defaultBranchOf = (listing: string): string =>
  pipe(
    Option.fromNullishOr(DEFAULT_BRANCH.exec(listing)?.groups?.["branch"]),
    Option.getOrElse(() => FALLBACK_BASE),
  );

const isBehind = (root: string) => (branch: string) =>
  Effect.gen(function* behind() {
    if ((yield* git(root, ["fetch", "--quiet", REMOTE, branch])) !== SUCCESS) {
      return false;
    }
    const contained = yield* git(root, [
      "merge-base",
      "--is-ancestor",
      `${REMOTE}/${branch}`,
      "HEAD",
    ]);
    return contained !== SUCCESS;
  });

const conflictMessage = (refs: readonly string[]): string =>
  `${Arr.join(refs, " and ")} has commits that conflict with this branch. Merge it, resolve the conflicts, and push again.`;

const mergedMessage = (refs: readonly string[], branch: string): string =>
  `Merged ${Arr.join(refs, " and ")} into ${branch}. Push again so the merged tree is checked and pushed.`;

/** @internal */
export const mergeRemote = (root: string): CommandEffect =>
  Effect.gen(function* merge() {
    const branch = yield* gitText(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
    if (Option.isNone(branch) || branch.value === DETACHED) {
      return;
    }
    const listing = yield* gitText(root, ["ls-remote", "--symref", REMOTE, "HEAD"]);
    const base = defaultBranchOf(Option.getOrElse(listing, () => ""));
    const behind = yield* Effect.filter(Arr.dedupe([base, branch.value]), isBehind(root));
    if (Arr.isReadonlyArrayEmpty(behind)) {
      return;
    }
    const refs = Arr.map(behind, (name) => `${REMOTE}/${name}`);
    if ((yield* git(root, ["merge", "--no-edit", ...refs])) !== SUCCESS) {
      yield* git(root, ["merge", "--abort"]);
      return yield* checksFailed(conflictMessage(refs));
    }
    return yield* checksFailed(mergedMessage(refs, branch.value));
  });
