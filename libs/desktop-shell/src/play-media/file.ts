import { convertFileSrc } from "@tauri-apps/api/core";
import { Effect } from "effect";
import type { Scope } from "effect";
import { constVoid } from "effect/Function";

import type { Mount, Player } from "#/player.ts";

/**
 * Position reported while the video element does not yet know its time or duration.
 * @hime5 desktop-shell.play-media.file.start
 */
const START = 0;

/** Replaces a not-yet-known video time, which is NaN or infinite, with the start position. */
const seconds = (value: number): number => {
  if (Number.isFinite(value)) {
    return value;
  }
  return START;
};

/** Puts a video element playing the local file onto the stage. */
const placed = ({ stage, opened }: Mount): Effect.Effect<HTMLVideoElement> =>
  Effect.sync(() => {
    const video = document.createElement("video");
    video.src = convertFileSrc(opened.location);
    video.preload = "auto";
    video.playsInline = true;
    stage.replaceChildren(video);
    return video;
  });

/** Empties the stage when local playback ends. */
const removed = ({ stage }: Mount): Effect.Effect<void> =>
  Effect.sync(() => {
    stage.replaceChildren();
  });

/** Plays a local media file in a video element and controls it as a player. */
export const mountFile = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  Effect.acquireRelease(placed(mount), () => removed(mount)).pipe(
    Effect.map((video) => ({
      time: () => ({ current: seconds(video.currentTime), duration: seconds(video.duration) }),
      seek: (to: number): void => {
        video.currentTime = to;
      },
      toggle: (): void => {
        if (video.paused) {
          Effect.tryPromise({ try: () => video.play(), catch: constVoid }).pipe(
            Effect.ignore,
            Effect.runFork,
          );
          return;
        }
        video.pause();
      },
    })),
  );
