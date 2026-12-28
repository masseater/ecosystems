import { Data, Effect, Option, Schedule, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import { mountPlayer } from "#/play-media/mount.ts";
import type { Player, Position } from "#/player.ts";

/** @hime5 desktop-shell.play-media.tick */
const TICK = "200 millis";

/** @hime5 desktop-shell.play-media.args */
const PlayArgs = Schema.Struct({
  opened: OpenedSchema,
  seek: Schema.Struct({ to: Schema.Finite, count: Schema.Int }),
  toggles: Schema.Int,
  marks: Schema.Int,
});

type Args = typeof PlayArgs.Type;

/**
 * @hime5 desktop-shell.play-media.report
 * @internal
 */
export type Report = Data.TaggedEnum<{
  Ticked: { readonly position: Position };
  Marked: { readonly at: number };
}>;

const { Ticked, Marked } = Data.taggedEnum<Report>();

const when = (moved: boolean, perform: () => readonly Report[]): readonly Report[] =>
  Option.match(
    Option.liftPredicate(perform, () => moved),
    { onNone: () => [], onSome: (run) => run() },
  );

const reportsOf = (player: Player, before: Args, now: Args): readonly Report[] => [
  ...when(now.seek.count !== before.seek.count, () => {
    player.seek(now.seek.to);
    return [Ticked({ position: { ...player.time(), current: now.seek.to } })];
  }),
  ...when(now.toggles !== before.toggles, () => {
    player.toggle();
    return [];
  }),
  ...when(now.marks !== before.marks, () => [Marked({ at: player.time().current })]),
];

const playing = (
  player: Player,
  first: Args,
  changes: Stream.Stream<Args>,
): Stream.Stream<Report> =>
  Stream.merge(
    Stream.fromEffectSchedule(
      Effect.sync(() => Ticked({ position: player.time() })),
      Schedule.spaced(TICK),
    ),
    changes.pipe(
      Stream.mapAccum(
        () => first,
        (before, now) => [now, reportsOf(player, before, now)],
      ),
    ),
  );

/**
 * Plays the opened media in its element and reports the position every 200 ms.
 * A change of `seek.count` seeks, of `toggles` plays or pauses, and of `marks`
 * reports the position at that moment.
 *
 * @internal
 */
export const PlayMedia = Mount.makeStream(
  "PlayMedia",
  { args: PlayArgs },
  (stage: HTMLElement, first, changes) =>
    Stream.unwrap(
      mountPlayer({ stage, opened: first.opened }).pipe(
        Effect.map((player) => playing(player, first, changes)),
      ),
    ),
);
