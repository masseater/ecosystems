import { Array as Arr, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";
import { numberOption } from "#/presets/options.ts";
import {
  MELODIC,
  hasRole,
  neighborsOf,
  reporterOf,
  topLineOf,
  tracksOf,
} from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/**
 * Twelve semitones, the default widest jump allowed between neighboring melody notes.
 * @hime5 fumx.melody-leap.octave
 */
const OCTAVE = 12;

/** Reads the widest allowed jump in semitones from the rule options, defaulting to an octave. */
const maxLeap = numberOption({ key: "max", fallback: OCTAVE });

/** Reports a pair of close melody notes whose interval is wider than the allowed jump. */
const checkStep =
  (report: Reporter, max: number) =>
  ([previous, next]: readonly [Sounding, Sounding]): void => {
    const leap = Math.abs(next.midi - previous.midi);
    if (leap > max && next.start - previous.end < TICKS_PER_WHOLE) {
      report(`${String(next.line)}:${String(next.start)}`, {
        line: next.line,
        column: next.column,
        message: `${next.track} leaps ${String(leap)} semitones from ${previous.spelling} to ${next.spelling}`,
        detail: "Make the jump smaller, or step back the other way right after it",
      });
    }
  };

/**
 * Lint rule that flags melodies jumping more than an octave between adjacent notes.
 * @hime5 fumx.check-pop.melody-leap
 */
export const melodyLeap: Rule = defineRule({
  meta: { description: "A melody does not jump further than an octave from one note to the next" },
  check: (context) => {
    const check = checkStep(reporterOf(context), maxLeap(context.options));
    const melodic = pipe(context.soundings, Arr.filter(hasRole(MELODIC)));
    for (const track of tracksOf(melodic)) {
      for (const step of neighborsOf(topLineOf(track))) {
        check(step);
      }
    }
  },
});
