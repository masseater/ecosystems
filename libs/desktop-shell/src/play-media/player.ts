import { useAtomValue } from "@effect/atom-react";
import { Effect, Option, Schedule, Stream, pipe } from "effect";
import { AsyncResult, Atom } from "effect/reactivity";

import { openedAtom } from "#/media/index.ts";
import { mountPlayer } from "#/play-media/mount.ts";
import { STILL } from "#/player.ts";
import type { Player, Position } from "#/player.ts";

/**
 * Interval at which the playback position is polled to keep the on-screen time current.
 * @hime5 desktop-shell.play-media.player.tick
 */
const TICK = "200 millis";

/**
 * Element the embedded player is mounted in, absent until the stage renders.
 * @internal
 * @hime5 desktop-shell.play-media.player.stage
 */
export const stageAtom = Atom.make(Option.none<HTMLElement>());

/**
 * Player mounted for the opened media in the current stage, remounted when either changes.
 * @internal
 * @hime5 desktop-shell.play-media.player.player
 */
export const playerAtom = Atom.make(
  Effect.fnUntraced(function* player(get) {
    const stage = yield* Effect.fromOption(get(stageAtom));
    const opened = yield* Effect.fromOption(get(openedAtom));
    return yield* mountPlayer({ stage, opened });
  }),
);

/**
 * Current time and duration of the playing media, refreshed on a fixed interval.
 * @hime5 desktop-shell.play-media.player.position
 */
const positionAtom = Atom.make((get) =>
  pipe(
    get.result(playerAtom),
    Effect.map((player) =>
      Stream.fromEffectSchedule(
        Effect.sync(() => player.time()),
        Schedule.spaced(TICK),
      ),
    ),
    Stream.unwrap,
  ),
);

/** Gives a component the mounted player once it is ready. */
export const usePlayer = (): Option.Option<Player> =>
  useAtomValue(playerAtom).pipe(AsyncResult.value);

/** Gives a component the playback position, standing still until the player reports one. */
export const usePosition = (): Position =>
  AsyncResult.getOrElse(useAtomValue(positionAtom), () => STILL);
