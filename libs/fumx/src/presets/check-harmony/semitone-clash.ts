import { Array as Arr, Match, Option, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { pitchClassOf } from "#/presets/pitch.ts";
import {
  hasRole,
  isPitched,
  overlappingPairs,
  reporterOf,
  soundingAt,
  sortByPitch,
} from "#/presets/voices.ts";
import type { Pair, Reporter } from "#/presets/voices.ts";

/**
 * Interval of one semitone, the harshest dissonance between two simultaneous notes.
 * @hime5 fumx.semitone-clash.minor-second
 */
const MINOR_SECOND = 1;

/**
 * Interval of thirteen semitones, a minor second widened by an octave, still heard as a clash.
 * @hime5 fumx.semitone-clash.minor-ninth
 */
const MINOR_NINTH = 13;

/**
 * MIDI pitch (B3) from which a semitone inside one track is treated as an intended cluster voicing
 * rather than a clash.
 * @hime5 fumx.semitone-clash.cluster-floor
 */
const CLUSTER_FLOOR = 59;

/**
 * Interval of four semitones above the bass, the chord third that marks a dominant chord.
 * @hime5 fumx.semitone-clash.major-third
 */
const MAJOR_THIRD = 4;

/**
 * Interval of ten semitones above the bass, the seventh that marks a dominant chord.
 * @hime5 fumx.semitone-clash.minor-seventh
 */
const MINOR_SEVENTH = 10;

/** Recognizes notes played by the low-register foundation track. */
const isBass = hasRole(["bass"]);

/** Decides whether a clashing low and high note are allowed anyway. */
type Excused = (bottom: Sounding, top: Sounding) => boolean;

/**
 * Allows clashes not involving the bass, and the flat ninth above the bass when the third and
 * seventh of a dominant chord sound with it.
 */
const dominantOver =
  (soundings: readonly Sounding[]): Excused =>
  (bottom, top) => {
    if (!isBass(bottom) && !isBass(top)) {
      return false;
    }
    if (!isBass(bottom) || top.midi - bottom.midi !== MINOR_NINTH) {
      return true;
    }
    const classes = pipe(
      soundingAt(soundings)(top.start),
      Arr.map((other) => pitchClassOf(other.midi - bottom.midi)),
    );
    return Arr.contains(classes, MAJOR_THIRD) && Arr.contains(classes, MINOR_SEVENTH);
  };

/** Gives the interval name of a clashing gap in semitones, or nothing for a consonant gap. */
const nameOfGap = (gap: number): Option.Option<string> =>
  Match.value(gap).pipe(
    Match.when(MINOR_SECOND, () => Option.some("minor 2nd")),
    Match.when(MINOR_NINTH, () => Option.some("minor 9th")),
    Match.orElse(() => Option.none()),
  );

/**
 * Tells whether two notes form a deliberate semitone cluster within one track in the middle or
 * upper register.
 */
const isCluster = (low: Sounding, high: Sounding): boolean =>
  low.track === high.track && high.midi - low.midi === MINOR_SECOND && low.midi >= CLUSTER_FLOOR;

/**
 * Reports two overlapping notes that sound a minor second or minor ninth apart unless they are a
 * cluster or excused.
 */
const checkPair =
  (report: Reporter, excused: Excused) =>
  (pair: Pair): void => {
    const [low, high] = sortByPitch(pair);
    const [, later] = pair;
    for (const [bottom, top] of Option.toArray(
      Option.all([Option.fromNullishOr(low), Option.fromNullishOr(high)]),
    )) {
      for (const name of Option.toArray(nameOfGap(top.midi - bottom.midi))) {
        if (!isCluster(bottom, top) && !excused(bottom, top)) {
          report(`${String(later.line)}:${String(bottom.midi)}:${String(top.midi)}`, {
            line: later.line,
            column: later.column,
            message: `${top.spelling} (${top.track}) and ${bottom.spelling} (${bottom.track}) clash a ${name} apart`,
            detail: "Move one of the two notes to a chord note",
          });
        }
      }
    }
  };

/**
 * Lint rule that flags notes grinding a semitone or minor ninth against each other, allowing the
 * flat ninth over a dominant bass.
 * @hime5 fumx.semitone-clash.rule
 */
export const semitoneClash: Rule = defineRule({
  meta: {
    description:
      "Parts do not sound a minor 2nd or minor 9th apart, except the flat 9th of a dominant over its bass",
  },
  check: (context) => {
    const pitched = pipe(context.soundings, Arr.filter(isPitched));
    const check = checkPair(reporterOf(context), dominantOver(pitched));
    for (const pair of overlappingPairs(pitched)) {
      check(pair);
    }
  },
});
