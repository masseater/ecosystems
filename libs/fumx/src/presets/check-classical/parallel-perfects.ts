import { Match, Option } from "effect";

import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { pitchClassOf } from "#/presets/pitch.ts";
import { neighborsOf, reporterOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

import { outerVoicesOf } from "./outer-voices.ts";
import type { OuterPair } from "./outer-voices.ts";

/** @hime5 fumx.parallel-perfects.unison Pitch class distance of an octave or unison between melody and bass. */
const UNISON = 0;

/** @hime5 fumx.parallel-perfects.fifth Pitch class distance of a perfect fifth between melody and bass, in semitones. */
const FIFTH = 7;

/** @hime5 fumx.parallel-perfects.still Direction value of a voice that does not move, which never counts as parallel motion. */
const STILL = 0;

const perfectName = (interval: number): Option.Option<string> =>
  Match.value(interval).pipe(
    Match.when(UNISON, () => Option.some("octaves")),
    Match.when(FIFTH, () => Option.some("fifths")),
    Match.orElse(() => Option.none()),
  );

const intervalOf = (pair: OuterPair): number => pitchClassOf(pair.melody.midi - pair.bass.midi);

const movesTogether = (previous: OuterPair, next: OuterPair): boolean => {
  const melody = Math.sign(next.melody.midi - previous.melody.midi);
  return melody !== STILL && melody === Math.sign(next.bass.midi - previous.bass.midi);
};

const checkMove =
  (report: Reporter) =>
  ([previous, next]: readonly [OuterPair, OuterPair]): void => {
    const name = perfectName(intervalOf(next));
    if (
      Option.isSome(name) &&
      intervalOf(previous) === intervalOf(next) &&
      movesTogether(previous, next)
    ) {
      report(`${String(next.melody.line)}:${String(next.tick)}`, {
        line: next.melody.line,
        column: next.melody.column,
        message: `Parallel ${name.value}: ${previous.melody.spelling}/${previous.bass.spelling} to ${next.melody.spelling}/${next.bass.spelling} between ${next.melody.track} and ${next.bass.track}`,
        detail: "Move the melody or the bass the other way",
      });
    }
  };

/** @hime5 fumx.parallel-perfects.rule Classical voice-leading rule that forbids parallel fifths and octaves between the outer voices. */
export const parallelPerfects: Rule = defineRule({
  meta: { description: "Melody and bass do not move in parallel fifths or octaves" },
  check: (context) => {
    const check = checkMove(reporterOf(context));
    for (const move of neighborsOf(outerVoicesOf(context.soundings))) {
      check(move);
    }
  },
});
