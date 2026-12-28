import { listen } from "@tauri-apps/api/event";
import { Effect, Queue, Stream } from "effect";
import { Subscription } from "effect/ui";

/**
 * Sends `message` on each Tauri event named `event`, for example when an MCP
 * tool saved a note and the app emits `marks-changed`. List it in a
 * component's `subscriptions`.
 *
 * @stability experimental
 */
export const following = <Msg>(event: string, message: Msg): Subscription.Subscription<Msg> =>
  Subscription.make(
    `following:${event}`,
    Stream.callback<Msg>((queue) =>
      Effect.acquireRelease(
        Effect.promise(() =>
          listen(event, () => {
            Queue.offerUnsafe(queue, message);
          }),
        ),
        (stop) => Effect.sync(stop),
      ),
    ),
  );
