import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { RepositoryFiles } from "./repository-files.ts";

/** @hime5 repo-kit.locked-packages.lockfile */
const LOCKFILE = "pnpm-lock.yaml";

/** @hime5 repo-kit.locked-packages.installed-lockfile */
const INSTALLED_LOCKFILE = `${NODE_MODULES_DIRECTORY}/.pnpm/lock.yaml`;

/** @hime5 repo-kit.locked-packages.not-installed */
const NOT_INSTALLED = "";

/** @hime5 repo-kit.locked-packages.separator */
const SEPARATOR = "\n";

export const lockedPackages = Effect.fn(function* lockedPackages(
  root: string,
): Effect.fn.Return<Option.Option<string>, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const locked = yield* files.hashFile(files.join(root, LOCKFILE));
  const installed = yield* files.hashFile(files.join(root, INSTALLED_LOCKFILE));
  const held = Option.getOrElse(installed, () => NOT_INSTALLED);
  return pipe(
    locked,
    Option.map((wanted) => Arr.join([wanted, held], SEPARATOR)),
  );
});
