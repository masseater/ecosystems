import { Array as Arr, Number as Num, Option, Predicate, Record as Rec, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule, RuleOptions } from "#/check-songs/index.ts";
import { midiOf } from "#/presets/pitch.ts";
import { reporterOf } from "#/presets/voices.ts";
import type { Reporter } from "#/presets/voices.ts";

/** Lowest and highest note names a part may use, such as C3 and C6. */
export type Range = readonly [string, string];

/** Allowed note span for each track or role, keyed by its name. */
export type Ranges = Readonly<Record<string, Range>>;

/**
 * Playable spans assumed for the melody, countermelody and bass when the options do not override
 * them.
 * @hime5 fumx.part-range.default-ranges
 */
export const DEFAULT_RANGES: Ranges = {
  melody: ["C3", "C6"],
  countermelody: ["C3", "C6"],
  bass: ["E1", "C4"],
};

/** Allowed span converted to MIDI numbers, with a label used in the report. */
interface Bounds {
  readonly low: number;
  readonly high: number;
  readonly name: string;
}

/**
 * Number of entries a configured span must have: its low and high note.
 * @hime5 fumx.part-range.range-length
 */
const RANGE_LENGTH = 2;

/** Checks that a configured value is a pair of note names before it is used. */
const isRange = (value: unknown): value is Range =>
  Arr.isArray(value) && value.length === RANGE_LENGTH && pipe(value, Arr.every(Predicate.isString));

/** Turns a pair of note names into MIDI limits, or nothing when either name cannot be read. */
const boundsOf = ([low, high]: Range): Option.Option<Bounds> =>
  Option.all({ low: midiOf(low), high: midiOf(high), name: Option.some(`${low}-${high}`) });

/** Merges the user's configured spans over the defaults so unset parts keep their usual limits. */
const configured = (options: RuleOptions): Readonly<Record<string, unknown>> =>
  pipe(
    Option.fromNullishOr(options["ranges"]),
    Option.filter(Predicate.isObject),
    Option.map((value): Readonly<Record<string, unknown>> => ({ ...DEFAULT_RANGES, ...value })),
    Option.getOrElse((): Readonly<Record<string, unknown>> => DEFAULT_RANGES),
  );

/** Builds the MIDI limits for every configured part, dropping entries that are not valid spans. */
const rangesOf = (options: RuleOptions): Readonly<Record<string, Bounds>> =>
  pipe(
    configured(options),
    Rec.toEntries,
    Arr.flatMap(([name, value]) =>
      pipe(
        Option.liftPredicate(value, isRange),
        Option.flatMap(boundsOf),
        Option.map((bounds): readonly [string, Bounds] => [name, bounds]),
        Option.toArray,
      ),
    ),
    Rec.fromEntries,
  );

/** Finds the limits that apply to a note, first by its track name and then by its role. */
const boundsFor =
  (ranges: Readonly<Record<string, Bounds>>) =>
  (sounding: Sounding): Option.Option<Bounds> =>
    pipe(
      ranges,
      Rec.get(sounding.track),
      Option.orElse(() =>
        pipe(
          sounding.role,
          Option.flatMap((role) => pipe(ranges, Rec.get(role))),
        ),
      ),
    );

/** Reports a note that falls outside the span its part can play or sing. */
const checkNote =
  (report: Reporter) =>
  (sounding: Sounding, bounds: Bounds): void => {
    if (!Num.between(sounding.midi, { minimum: bounds.low, maximum: bounds.high })) {
      report(`${String(sounding.line)}:${String(sounding.column)}`, {
        line: sounding.line,
        column: sounding.column,
        message: `${sounding.spelling} in ${sounding.track} is outside ${bounds.name}`,
        detail: "Move the phrase an octave, or set the range of this track",
      });
    }
  };

/**
 * Lint rule that flags notes beyond what the singer or instrument of their part can reach.
 * @hime5 fumx.check-pop.part-range
 */
export const partRange: Rule = defineRule({
  meta: { description: "Each part stays inside the range its singer or instrument can play" },
  check: (context) => {
    const check = checkNote(reporterOf(context));
    const lookup = boundsFor(rangesOf(context.options));
    for (const sounding of context.soundings) {
      for (const bounds of Option.toArray(lookup(sounding))) {
        check(sounding, bounds);
      }
    }
  },
});
