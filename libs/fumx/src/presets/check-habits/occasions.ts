import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { RuleContext } from "#/lint.ts";
import { progressionOf } from "#/presets/degrees.ts";
import type { Step } from "#/presets/degrees.ts";
import { mixFactsOf, placeIn, trackKeyOf } from "#/presets/mix-facts.ts";
import type { MixFact, MixPlace } from "#/presets/mix-facts.ts";
import { mixKeyOf } from "#/presets/mix-habit.ts";
import type { MixHabit } from "#/presets/mix-habit.ts";
import type { Subject } from "#/presets/style-rules.ts";

/**
 * Index of the first step or bar after the opening one, which has something before it.
 * @hime5 fumx.occasions.first
 */
const FIRST = 1;

/** A place in a song where a habit could apply, and whether it does there. */
export interface Occasion {
  readonly id: string;
  readonly line: number;
  readonly column: number;
  readonly holds: boolean;
}

/** The chord change form of a habit subject. */
type Chord = Extract<Subject, { readonly type: "chord" }>;

/** Tells whether the steps so far end with the given context. */
const follows = (before: readonly Step[], context: string): boolean => {
  const words = Str.split(" ")(context);
  return (
    before.length >= words.length &&
    pipe(
      Arr.takeRight(before, words.length),
      Arr.map((step) => step.token),
      Arr.join(" "),
    ) === context
  );
};

/** Every step after the habit's context, marked by whether the expected chord came next. */
const chordOccasions =
  (context: RuleContext) =>
  (chord: Chord): readonly Occasion[] => {
    const steps = progressionOf(context.soundings)(context.song);
    return pipe(
      Arr.makeBy(steps.length, (index) => index),
      Arr.drop(FIRST),
      Arr.filter((index) => follows(Arr.take(steps, index), chord.context)),
      Arr.map((index) => {
        const step = Arr.getUnsafe(steps, index);
        return {
          id: String(index),
          line: step.line,
          column: step.column,
          holds: step.token === chord.next,
        };
      }),
    );
  };

/** Bars after the first where a section or rehearsal mark begins. */
const sectionStartsOf = (context: RuleContext): readonly number[] =>
  pipe(
    context.song.bars,
    Arr.drop(FIRST),
    Arr.filter((bar) => Option.isSome(bar.section) || Option.isSome(bar.mark)),
    Arr.map((bar) => bar.index),
  );

/** Occasion at a mix place. */
const occasionAt = (place: MixPlace, holds: boolean): Occasion => ({
  id: String(place.bar),
  line: place.line,
  column: place.column,
  holds,
});

/** Tells whether the song's mix facts contain the habit, at a given bar or anywhere. */
const has =
  (facts: readonly MixFact[], habit: MixHabit) =>
  (bar: Option.Option<number>): boolean =>
    pipe(
      facts,
      Arr.some(
        (fact) =>
          mixKeyOf(fact.habit) === mixKeyOf(habit) &&
          Option.match(bar, { onNone: () => true, onSome: (at) => fact.place.bar === at }),
      ),
    );

/**
 * Places on matching tracks where a mix habit could apply: the start for static habits, each
 * section start for moves.
 */
const mixOccasions =
  (context: RuleContext) =>
  (habit: MixHabit): readonly Occasion[] => {
    const facts = mixFactsOf(context.soundings)(context.song);
    const place = placeIn(context.soundings);
    const tracks = pipe(
      context.song.tracks,
      Arr.filter((track) => trackKeyOf(track.name) === habit.track),
    );
    if (habit.type !== "move") {
      return pipe(
        tracks,
        Arr.map((track) =>
          occasionAt(place({ track: track.name, bar: FIRST }), has(facts, habit)(Option.none())),
        ),
      );
    }
    return pipe(
      tracks,
      Arr.flatMap((track) =>
        pipe(
          sectionStartsOf(context),
          Arr.map((bar) =>
            occasionAt(place({ track: track.name, bar }), has(facts, habit)(Option.some(bar))),
          ),
        ),
      ),
    );
  };

/** Places in the song where a habit subject could apply, for chord or mix habits. */
export const occasionsOf =
  (context: RuleContext) =>
  (subject: Subject): readonly Occasion[] => {
    if (subject.type === "chord") {
      return chordOccasions(context)(subject);
    }
    return mixOccasions(context)(subject);
  };
