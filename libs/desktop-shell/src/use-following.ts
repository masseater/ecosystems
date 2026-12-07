import { listen } from "@tauri-apps/api/event";
import { Effect, Fiber } from "effect";
import { useEffect } from "react";

/** Backend event to listen for and what to run each time it arrives. */
export type Following = Readonly<{ event: string; refresh: () => void }>;

/** Listens for a Tauri event until interrupted, removing the listener on the way out. */
const following = ({ event, refresh }: Following): Effect.Effect<never> =>
  Effect.acquireRelease(
    Effect.promise(() => listen(event, refresh)),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.andThen(Effect.never), Effect.scoped);

/**
 * Refreshes a screen whenever the Rust side emits the given event, listening only while the
 * component is mounted.
 */
export const useFollowing = ({ event, refresh }: Following): void => {
  useEffect(() => {
    const fiber = Effect.runFork(following({ event, refresh }));
    return (): void => {
      fiber.pipe(Fiber.interrupt, Effect.runFork);
    };
  }, [event, refresh]);
};
