import { isWithin, parent, toPosix } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, Match, String as Str, pipe } from "effect";

import type { LookedAt } from "#/read-format/index.ts";

/** @hime5 content-modules.import-in-vite.reread.events */
const APPEARING_AND_VANISHING = ["add", "addDir", "unlink", "unlinkDir"] as const;

/** @hime5 content-modules.import-in-vite.reread.watcher */
type Watcher = Readonly<{
  on: (event: string, listener: (path: string) => void) => unknown;
  emit: (event: string, path: string) => unknown;
}>;

const parentOf = (path: string): string =>
  Match.value(parent(path)).pipe(
    Match.when(
      (directory) => Str.endsWith(":")(directory),
      (directory) => `${directory}/`,
    ),
    Match.orElse((directory) => directory),
  );

const wasLookedFor =
  (path: string) =>
  ({ files, directories, trees }: LookedAt): boolean =>
    files.has(path) ||
    directories.has(path) ||
    directories.has(parentOf(path)) ||
    pipe(
      [...trees],
      Arr.some((tree) => isWithin(tree)(path)),
    );

/** @internal */
export const rereadWhenFilesAppear = (
  { watcher }: Readonly<{ readonly watcher: Watcher }>,
  lookedAtBy: ReadonlyMap<string, LookedAt>,
  isWritten: (path: string) => boolean,
): Effect.Effect<void> => {
  const reread = (path: string): void => {
    const normalized = toPosix(path);
    if (isWritten(normalized)) {
      return;
    }
    for (const [source, lookedAt] of lookedAtBy) {
      if (toPosix(source) !== normalized && wasLookedFor(normalized)(lookedAt)) {
        watcher.emit("change", source);
      }
    }
  };
  return Effect.sync(() => {
    for (const event of APPEARING_AND_VANISHING) {
      watcher.on(event, reread);
    }
  });
};
