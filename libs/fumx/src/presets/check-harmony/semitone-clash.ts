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

/** @hime5 fumx.semitone-clash.minor-second Interval of one semitone, the harshest dissonance between two simultaneous notes. */
const MINOR_SECOND = 1;

/** @hime5 fumx.semitone-clash.minor-ninth Interval of thirteen semitones, a minor second widened by an octave, still heard as a clash. */
const MINOR_NINTH = 13;

/** @hime5 fumx.semitone-clash.cluster-floor MIDI pitch (B3) from which a semitone inside one track is treated as an intended cluster voicing rather than a clash. */
const CLUSTER_FLOOR = 59;

/** @hime5 fumx.semitone-clash.major-third Interval of four semitones above the bass, the chord third that marks a dominant chord. */
const MAJOR_THIRD = 4;

/** @hime5 fumx.semitone-clash.minor-seventh Interval of ten semitones above the bass, the seventh that marks a dominant chord. */
const MINOR_SEVENTH = 10;

const isBass = hasRole(["bass"]);

type Excused = (bottom: Sounding, top: Sounding) => boolean;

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

const nameOfGap = (gap: number): Option.Option<string> =>
  Match.value(gap).pipe(
    Match.when(MINOR_SECOND, () => Option.some("minor 2nd")),
    Match.when(MINOR_NINTH, () => Option.some("minor 9th")),
    Match.orElse(() => Option.none()),
  );

const isCluster = (low: Sounding, high: Sounding): boolean =>
  low.track === high.track && high.midi - low.midi === MINOR_SECOND && low.midi >= CLUSTER_FLOOR;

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

/** @hime5 fumx.semitone-clash.rule Lint rule that flags notes grinding a semitone or minor ninth against each other, allowing the flat ninth over a dominant bass. */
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
