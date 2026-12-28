import { listen } from "@tauri-apps/api/event";
import { Effect, Queue, Stream } from "effect";
import { Subscription } from "effect/ui";

/** @stability experimental */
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
