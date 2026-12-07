import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import type { Song } from "#/index.ts";
import { pitchClassOf } from "#/presets/pitch.ts";
import {
  MELODIC,
  hasRole,
  neighborsOf,
  reporterOf,
  topLineOf,
  tracksOf,
} from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

import { outerVoicesOf } from "./outer-voices.ts";

/**
 * Intervals above the bass, in semitones, that classical harmony treats as dissonant, named for
 * reading.
 * @hime5 fumx.unresolved-dissonance.dissonant-steps
 */
const DISSONANT_STEPS = {
  minorSecond: 1,
  majorSecond: 2,
  fourth: 5,
  tritone: 6,
  minorSeventh: 10,
  majorSeventh: 11,
};

/**
 * Semitone distances above the bass that count as dissonant.
 * @hime5 fumx.unresolved-dissonance.dissonant
 */
const DISSONANT = Rec.values(DISSONANT_STEPS);

/**
 * Melodic moves of a half or whole step down that resolve a dissonance.
 * @hime5 fumx.unresolved-dissonance.step-down
 */
const STEP_DOWN = Rec.values({ halfStep: -1, wholeStep: -2 });

/**
 * Number of halves a bar with an even meter numerator splits into, each starting a strong beat.
 * @hime5 fumx.unresolved-dissonance.halves
 */
const HALVES = 2;

/**
 * Remainder of a position that falls exactly on a strong beat.
 * @hime5 fumx.unresolved-dissonance.on-beat
 */
const ON_BEAT = 0;

/**
 * Distance between strong beats in a bar: half the bar in an even meter, the whole bar otherwise.
 */
const strongLength = (length: number, numerator: number): number => {
  if (numerator % HALVES === ON_BEAT) {
    return length / HALVES;
  }
  return length;
};

/** Tells whether a note starts on a strong beat of its bar. */
const isStrongBeat =
  (song: Song) =>
  (sounding: Sounding): boolean =>
    pipe(
      song.bars,
      Arr.findFirst((bar) => bar.index === sounding.bar),
      Option.exists(
        (bar) =>
          (sounding.start - bar.start) % strongLength(bar.length, bar.meter.numerator) === ON_BEAT,
      ),
    );

/** Looks up the bass note sounding at a tick, if any. */
type BassAt = (tick: number) => Option.Option<Sounding>;

/** Builds a lookup of the bass note at each tick from the outer voices of a song. */
const bassOf = (soundings: readonly Sounding[]): BassAt => {
  const pairs = outerVoicesOf(soundings);
  return (tick) =>
    pipe(
      pairs,
      Arr.findFirst((pair) => pair.tick === tick),
      Option.map((pair) => pair.bass),
    );
};

/**
 * Reports a melody note on a strong beat that is dissonant against the bass and not followed by a
 * step down.
 */
const checkNote =
  (report: Reporter, strong: (sounding: Sounding) => boolean, bassAt: BassAt) =>
  ([note, next]: readonly [Sounding, Option.Option<Sounding>]): void => {
    const dissonant = Option.exists(bassAt(note.start), (bass) =>
      Arr.contains(DISSONANT, pitchClassOf(note.midi - bass.midi)),
    );
    const resolved = Option.exists(next, (found) =>
      Arr.contains(STEP_DOWN, found.midi - note.midi),
    );
    if (strong(note) && dissonant && !resolved) {
      report(`${String(note.line)}:${String(note.start)}`, {
        line: note.line,
        column: note.column,
        message: `${note.spelling} in ${note.track} is dissonant against the bass and does not step down`,
        detail: "Move the next note down a step",
      });
    }
  };

/** Pairs each note of a line with the note after it, the last one with none. */
const withNext = (
  line: readonly Sounding[],
): readonly (readonly [Sounding, Option.Option<Sounding>])[] => [
  ...pipe(
    neighborsOf(line),
    Arr.map(([note, next]): readonly [Sounding, Option.Option<Sounding>] => [
      note,
      Option.some(next),
    ]),
  ),
  ...pipe(
    Arr.last(line),
    Option.map((note): readonly [Sounding, Option.Option<Sounding>] => [note, Option.none()]),
    Option.toArray,
  ),
];

/**
 * Classical rule that a dissonant melody note on a strong beat must resolve by stepping down.
 * @hime5 fumx.unresolved-dissonance.rule
 */
export const unresolvedDissonance: Rule = defineRule({
  meta: { description: "A dissonant melody note on a strong beat steps down to resolve" },
  check: (context) => {
    const check = checkNote(
      reporterOf(context),
      isStrongBeat(context.song),
      bassOf(context.soundings),
    );
    const melodic = pipe(context.soundings, Arr.filter(hasRole(MELODIC)));
    for (const track of tracksOf(melodic)) {
      for (const entry of withNext(topLineOf(track))) {
        check(entry);
      }
    }
  },
});
