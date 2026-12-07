import { Effect, MutableRef } from "effect";
import type { Scope } from "effect";
import { createNiconicoEngine } from "niconico-embed-player";

import type { Mount, Player } from "#/player.ts";

/**
 * Embeds a niconico video on the stage and controls it as a player, tracking whether it is playing
 * to toggle it.
 */
export const mountNiconico = ({
  stage,
  opened,
}: Mount): Effect.Effect<Player, never, Scope.Scope> => {
  const playing = MutableRef.make(false);
  const stopped = (): void => {
    MutableRef.set(playing, false);
  };
  const created = Effect.sync(() =>
    createNiconicoEngine(
      stage,
      { videoId: opened.media.source.id, title: "niconico" },
      {
        onPlaying: () => {
          MutableRef.set(playing, true);
        },
        onPaused: stopped,
        onEnded: stopped,
      },
    ),
  );
  return Effect.acquireRelease(created, (engine) =>
    Effect.sync(() => {
      engine.destroy();
    }),
  ).pipe(
    Effect.map((engine) => ({
      time: () => engine.time(),
      seek: (seconds: number): void => {
        engine.seek(seconds);
      },
      toggle: (): void => {
        if (MutableRef.get(playing)) {
          engine.pause();
          return;
        }
        engine.play();
      },
    })),
  );
};
