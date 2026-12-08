import { useAtomSet } from "@effect/atom-react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Array as Arr, Effect, Fiber, Option } from "effect";
import { constVoid } from "effect/Function";
import { useEffect } from "react";

import { openFileAtom } from "#/open-media/open.ts";

/**
 * Opens the first file dropped on the webview until interrupted, removing the listener afterwards.
 */
const listening = (open: (path: string) => void): Effect.Effect<never> =>
  Effect.acquireRelease(
    Effect.promise(() =>
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === "drop") {
          Option.map(Arr.head(payload.paths), open);
        }
      }),
    ),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.andThen(Effect.never), Effect.scoped);

/** Opens a file dropped onto the window while enabled. */
export const useFileDrop = (enabled: boolean): void => {
  const open = useAtomSet(openFileAtom);
  useEffect(() => {
    if (!enabled) {
      return constVoid;
    }
    const fiber = Effect.runFork(listening(open));
    return (): void => {
      fiber.pipe(Fiber.interrupt, Effect.runFork);
    };
  }, [enabled, open]);
};
