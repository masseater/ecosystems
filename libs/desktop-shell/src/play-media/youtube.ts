import { Effect, Option, Predicate, pipe } from "effect";
import type { Scope } from "effect";

import type { Mount, Player } from "#/player.ts";

/**
 * Value of the YouTube API's loaded flag once the iframe script has finished loading.
 * @hime5 desktop-shell.youtube.loaded
 */
const LOADED = 1;

/** Tells whether a value is a function to call, here a previously installed ready handler. */
const isCallback = (value: unknown): value is () => void => Predicate.isFunction(value);

/** Tells whether the YouTube iframe API is already loaded on the page. */
const apiReady = (): boolean =>
  "YT" in globalThis &&
  pipe(
    Option.liftPredicate(YT, Predicate.hasProperty("loaded")),
    Option.exists(({ loaded }) => loaded === LOADED),
  );

/**
 * Completes once the YouTube iframe API is loaded, chaining any ready handler installed before.
 * @hime5 desktop-shell.youtube.when-api-ready
 */
const whenApiReady: Effect.Effect<void> = Effect.callback((resume) => {
  if (apiReady()) {
    resume(Effect.void);
    return;
  }
  const previous: unknown = pipe(
    Option.liftPredicate(globalThis, Predicate.hasProperty("onYouTubeIframeAPIReady")),
    Option.map((found) => found.onYouTubeIframeAPIReady),
    Option.getOrUndefined,
  );
  Reflect.set(globalThis, "onYouTubeIframeAPIReady", () => {
    if (isCallback(previous)) {
      previous();
    }
    resume(Effect.void);
  });
});

/** A YouTube player together with the element that hosts it on the stage. */
type Embedded = Readonly<{ player: Readonly<YT.Player>; host: HTMLElement }>;

/** Destroys the YouTube player and removes its host element. */
const removed = ({ player, host }: Embedded): Effect.Effect<void> =>
  Effect.sync(() => {
    player.destroy();
    host.remove();
  });

/** Creates a YouTube player for the opened video and completes when it is ready. */
const created = (mount: Mount): Effect.Effect<Embedded> =>
  Effect.callback((resume) => {
    const host = document.createElement("div");
    mount.stage.replaceChildren(host);
    const player = new YT.Player(host, {
      videoId: mount.opened.media.source.id,
      width: "100%",
      height: "100%",
      events: {
        onReady: (): void => {
          resume(Effect.succeed({ player, host }));
        },
      },
    });
    return removed({ player, host });
  });

/** Keeps a YouTube player for the life of the scope, removing it afterwards. */
const owned = (mount: Mount): Effect.Effect<Embedded, never, Scope.Scope> =>
  Effect.acquireRelease(created(mount), removed);

/** Embeds a YouTube video on the stage once the API is loaded and controls it as a player. */
export const mountYoutube = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  whenApiReady.pipe(
    Effect.andThen(owned(mount)),
    Effect.map(({ player }) => ({
      time: () => ({ current: player.getCurrentTime(), duration: player.getDuration() }),
      seek: (seconds: number): void => {
        player.seekTo(seconds, true);
      },
      toggle: (): void => {
        if (player.getPlayerState() === YT.PlayerState.PLAYING) {
          player.pauseVideo();
          return;
        }
        player.playVideo();
      },
    })),
  );
