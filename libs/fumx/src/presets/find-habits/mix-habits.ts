import { Array as Arr, Number as Num, Order, Record as Rec, pipe } from "effect";

import { mixKeyOf } from "#/presets/mix-habit.ts";
import type { MixHabit } from "#/presets/mix-habit.ts";

import type { Place, StyleSong } from "./habits.ts";

/** @hime5 fumx.habits.mix-habit-found */
export interface MixHabitFound {
  readonly habit: MixHabit;
  readonly key: string;
  readonly songs: number;
  readonly count: number;
  readonly evidence: readonly Place[];
}

/** @hime5 fumx.habits.mix-habit-input */
export interface MixHabitInput {
  readonly songs: readonly StyleSong[];
  readonly minSongs: number;
}

/** @hime5 fumx.habits.mix-seen */
interface Seen {
  readonly habit: MixHabit;
  readonly key: string;
  readonly place: Place;
}

const seenIn = (song: StyleSong): readonly Seen[] =>
  pipe(
    song.mix,
    Arr.map((fact) => ({
      habit: fact.habit,
      key: mixKeyOf(fact.habit),
      place: { song: song.name, ...fact.place },
    })),
  );

const foundOf = (same: Arr.NonEmptyReadonlyArray<Seen>): MixHabitFound => {
  const first = Arr.headNonEmpty(same);
  return {
    habit: first.habit,
    key: first.key,
    songs: pipe(
      same,
      Arr.map((seen) => seen.place.song),
      Arr.dedupe,
      Arr.length,
    ),
    count: same.length,
    evidence: pipe(
      same,
      Arr.map((seen) => seen.place),
    ),
  };
};

const byReach = Order.combine(
  Order.mapInput(Num.Order, (found: MixHabitFound) => -found.songs),
  Order.mapInput(Num.Order, (found: MixHabitFound) => -found.count),
);

export const mixHabitsOf = ({ songs, minSongs }: MixHabitInput): readonly MixHabitFound[] =>
  pipe(
    songs,
    Arr.flatMap(seenIn),
    Arr.groupBy((seen) => seen.key),
    Rec.values,
    Arr.map(foundOf),
    Arr.filter((found) => found.songs >= minSongs),
    Arr.sortBy(byReach),
  );
