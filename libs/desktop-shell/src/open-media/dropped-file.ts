import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Array as Arr, Effect, Option, Queue, Stream } from "effect";

/**
 * @hime5 desktop-shell.dropped-file.paths
 * @internal
 */
export const droppedFiles = Stream.callback<string>((queue) =>
  Effect.acquireRelease(
    Effect.promise(() =>
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === "drop") {
          Option.map(Arr.head(payload.paths), (path) => Queue.offerUnsafe(queue, path));
        }
      }),
    ),
    (stop) => Effect.sync(stop),
  ),
);
