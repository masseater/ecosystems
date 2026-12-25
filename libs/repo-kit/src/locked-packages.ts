import { Array as Arr, Effect, Option, pipe } from "effect";

import { RepositoryFiles } from "./repository-files.ts";

/** @hime5 repo-kit.locked-packages.lockfile */
const LOCKFILE = "pnpm-lock.yaml";

/** @hime5 repo-kit.locked-packages.installed-lockfile */
const INSTALLED_LOCKFILE = "node_modules/.pnpm/lock.yaml";

/** @hime5 repo-kit.locked-packages.not-installed */
const NOT_INSTALLED = "";

/** @hime5 repo-kit.locked-packages.separator */
const SEPARATOR = "\n";

export const lockedPackages = (
  root: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  Effect.gen(function* readLockfiles() {
    const files = yield* RepositoryFiles;
    const locked = yield* files.hashFile(files.join(root, LOCKFILE));
    const installed = yield* files.hashFile(files.join(root, INSTALLED_LOCKFILE));
    const held = Option.getOrElse(installed, () => NOT_INSTALLED);
    return pipe(
      locked,
      Option.map((wanted) => Arr.join([wanted, held], SEPARATOR)),
    );
  });
