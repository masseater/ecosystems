import { Array as Arr, Option, String as Str, pipe } from "effect";

import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { progressionOf } from "#/presets/degrees.ts";
import type { Step } from "#/presets/degrees.ts";
import { reporterOf } from "#/presets/voices.ts";

/** A well-known chord progression, given by its display label and its sequence of scale degrees. */
export interface Progression {
  readonly name: string;
  readonly degrees: readonly string[];
}

/**
 * Catalog of famous progressions, from J-pop staples to jazz and flamenco cadences, that the rule
 * looks for in a song.
 * @hime5 fumx.named.progressions
 */
export const PROGRESSIONS: readonly Progression[] = [
  { name: "丸サ進行 (Just the Two of Us)", degrees: ["IVM7", "III7", "VIm7"] },
  { name: "王道進行", degrees: ["IV", "V", "IIIm", "VIm"] },
  { name: "小室進行", degrees: ["VIm", "IV", "V", "I"] },
  { name: "カノン進行", degrees: ["I", "V", "VIm", "IIIm", "IV", "I", "IV", "V"] },
  { name: "ii–V–I", degrees: ["IIm", "V", "I"] },
  { name: "Andalusian cadence", degrees: ["VIm", "V", "IV", "III"] },
];

/**
 * Offset where a chord token begins, used when cutting off its seventh-chord suffix.
 * @hime5 fumx.named.token-start
 */
const START = 0;

/**
 * Maps seventh-chord suffixes to the triad they extend, so a progression matches whether or not
 * sevenths are played.
 * @hime5 fumx.named.chord-families
 */
const FAMILIES = [
  ["M7", ""],
  ["m7b5", "dim"],
  ["m7", "m"],
  ["dim7", "dim"],
  ["7", ""],
] as const;

/**
 * Reduces a chord token to its underlying triad so seventh chords compare equal to plain triads.
 */
const familyOf = (token: string): string =>
  pipe(
    FAMILIES,
    Arr.findFirst(([suffix]) => Str.endsWith(suffix)(token)),
    Option.match({
      onNone: () => token,
      onSome: ([suffix, triad]) =>
        `${Str.slice(START, token.length - suffix.length)(token)}${triad}`,
    }),
  );

/** Tells whether a progression's degrees occur in the song's steps starting at a given position. */
const matches =
  (steps: readonly Step[], degrees: readonly string[]) =>
  (start: number): boolean =>
    pipe(
      degrees,
      Arr.every((degree, offset) =>
        pipe(
          Arr.get(steps, start + offset),
          Option.exists((step) => familyOf(step.token) === familyOf(degree)),
        ),
      ),
    );

/**
 * Lint rule that reports where each well-known progression starts in a song, as information for the
 * writer.
 * @hime5 fumx.named.named-progression-rule
 */
export const namedProgression: Rule = defineRule({
  meta: { description: "Names the well-known chord progressions a song uses" },
  check: (context) => {
    const steps = progressionOf(context.soundings)(context.song);
    const report = reporterOf(context);
    for (const progression of PROGRESSIONS) {
      const starts = pipe(
        Arr.makeBy(steps.length, (index) => index),
        Arr.filter(matches(steps, progression.degrees)),
      );
      for (const step of pipe(
        starts,
        Arr.flatMap((start) => Option.toArray(Arr.get(steps, start))),
      )) {
        report(`${progression.name}:${String(step.line)}:${String(step.bar)}`, {
          line: step.line,
          column: step.column,
          message: `${progression.name} (${Arr.join(progression.degrees, "–")}) starts in bar ${String(step.bar)}`,
        });
      }
    }
  },
});
