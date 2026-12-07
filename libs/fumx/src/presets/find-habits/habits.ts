import {
  Array as Arr,
  Number as Num,
  Option,
  Order,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import type { Step } from "#/presets/degrees.ts";
import type { MixFact } from "#/presets/mix-facts.ts";
import { longestContext } from "#/presets/style-table.ts";
import type { StyleTable } from "#/presets/style-table.ts";

/**
 * Index of the first step that has a preceding context.
 * @hime5 fumx.habits.first
 */
const FIRST = 1;

/**
 * Baseline count of a chord that never follows the context.
 * @hime5 fumx.habits.never
 */
const NEVER = 0;

/** A song reduced to its chord steps and mix facts for habit finding. */
export interface StyleSong {
  readonly name: string;
  readonly steps: readonly Step[];
  readonly mix: readonly MixFact[];
}

/**
 * Thresholds a change must pass to count as a habit: songs it appears in, its share in them, its
 * baseline share ceiling and the context sightings required.
 */
export interface HabitLimits {
  readonly songs: number;
  readonly share: number;
  readonly baseline: number;
  readonly seen: number;
}

/**
 * Thresholds habit finding uses unless the caller gives its own.
 * @hime5 fumx.habits.default-limits
 */
export const DEFAULT_LIMITS: HabitLimits = { songs: 2, share: 0.3, baseline: 0.03, seen: 8 };

/** Song, bar and source position where a habit was found. */
export interface Place {
  readonly song: string;
  readonly bar: number;
  readonly line: number;
  readonly column: number;
}

/**
 * A chord change the songs make often that the baseline rarely makes, with how widely it appears
 * and where.
 */
export interface Habit {
  readonly context: string;
  readonly next: string;
  readonly songs: number;
  readonly count: number;
  readonly share: number;
  readonly baselineShare: number;
  readonly evidence: readonly Place[];
}

/** Songs to learn from, the baseline table they are compared against, and the thresholds. */
export interface HabitInput {
  readonly songs: readonly StyleSong[];
  readonly baseline: StyleTable;
  readonly limits: HabitLimits;
}

/** One rare change in a song, with its baseline share and place. */
interface Occurrence {
  readonly context: string;
  readonly next: string;
  readonly baselineShare: number;
  readonly place: Place;
}

/** Changes in a song that the baseline makes less often than the limit allows. */
const occurrencesIn =
  (baseline: StyleTable, limits: HabitLimits) =>
  (song: StyleSong): readonly Occurrence[] =>
    pipe(
      Arr.drop(
        Arr.makeBy(song.steps.length, (index) => index),
        FIRST,
      ),
      Arr.flatMap((index) => {
        const step = Arr.getUnsafe(song.steps, index);
        return pipe(
          longestContext({ table: baseline, seen: limits.seen })(Arr.take(song.steps, index)),
          Option.map((context) => ({
            context: context.words,
            next: step.token,
            baselineShare:
              Option.getOrElse(Rec.get(context.next, step.token), () => NEVER) / context.total,
            place: { song: song.name, bar: step.bar, line: step.line, column: step.column },
          })),
          Option.filter((occurrence) => occurrence.baselineShare < limits.baseline),
          Option.toArray,
        );
      }),
    );

/** Tells whether tokens joined with spaces equal a context string. */
const matches = (tokens: readonly string[], words: string): boolean =>
  Arr.join(tokens, " ") === words;

/** Share of the steps after a context in the songs that go to the given chord. */
const styleShareOf =
  (songs: readonly StyleSong[]) =>
  (context: string, next: string): number => {
    const { length } = Str.split(" ")(context);
    const following = pipe(
      songs,
      Arr.flatMap((song) => {
        const tokens = pipe(
          song.steps,
          Arr.map((step) => step.token),
        );
        return pipe(
          Arr.makeBy(tokens.length, (index) => index),
          Arr.filter(
            (index) => index >= length && matches(tokens.slice(index - length, index), context),
          ),
          Arr.map((index) => Arr.getUnsafe(tokens, index)),
        );
      }),
    );
    return Arr.countBy(following, (token) => token === next) / following.length;
  };

/** Combines occurrences of the same change into one habit with its reach and evidence. */
const habitOf =
  (share: (context: string, next: string) => number) =>
  (same: Arr.NonEmptyReadonlyArray<Occurrence>): Habit => {
    const first = Arr.headNonEmpty(same);
    return {
      context: first.context,
      next: first.next,
      songs: pipe(
        same,
        Arr.map((occurrence) => occurrence.place.song),
        Arr.dedupe,
        Arr.length,
      ),
      count: same.length,
      share: share(first.context, first.next),
      baselineShare: first.baselineShare,
      evidence: pipe(
        same,
        Arr.map((occurrence) => occurrence.place),
      ),
    };
  };

/** Orders habits by the number of songs, then by occurrences, most first. */
const byReach = Order.combine(
  Order.mapInput(Num.Order, (habit: Habit) => -habit.songs),
  Order.mapInput(Num.Order, (habit: Habit) => -habit.count),
);

/**
 * Finds the chord changes the songs share that the baseline rarely makes, most widespread first.
 */
export const habitsOf = ({ songs, baseline, limits }: HabitInput): readonly Habit[] => {
  const toHabit = habitOf(styleShareOf(songs));
  return pipe(
    songs,
    Arr.flatMap(occurrencesIn(baseline, limits)),
    Arr.groupBy((occurrence) => `${occurrence.context}\u0000${occurrence.next}`),
    Rec.values,
    Arr.map(toHabit),
    Arr.filter((habit) => habit.songs >= limits.songs && habit.share >= limits.share),
    Arr.sortBy(byReach),
  );
};
