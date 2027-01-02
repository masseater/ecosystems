import { isInside, parent } from "@r_masseater/quinvaro";
import { Array as Arr, Effect, pipe } from "effect";
import type { ViteDevServer } from "vite-plus";

import type { LookedAt } from "#/read-format/index.ts";

/** @hime5 content-modules.import-in-vite.reread.events */
const APPEARING_AND_VANISHING = ["add", "addDir", "unlink", "unlinkDir"] as const;

const wasLookedFor =
  (path: string) =>
  ({ files, directories, trees }: LookedAt): boolean =>
    files.has(path) ||
    directories.has(parent(path)) ||
    pipe(
      [...trees],
      Arr.some((tree) => isInside(tree)(path)),
    );

/** @internal */
export const rereadWhenFilesAppear = (
  { watcher }: ViteDevServer,
  lookedAtBy: ReadonlyMap<string, LookedAt>,
  isWritten: (path: string) => boolean,
): Effect.Effect<void> => {
  const reread = (path: string): void => {
    if (isWritten(path)) {
      return;
    }
    for (const [source, lookedAt] of lookedAtBy) {
      if (source !== path && wasLookedFor(path)(lookedAt)) {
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
