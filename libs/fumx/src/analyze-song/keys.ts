import { Array as Arr, Number as Num, Option, Order, Record, Schema, pipe } from "effect";

import type { Song } from "#/song/index.ts";

import { overlapOf, soundingsOf } from "./sounding.ts";
import type { Sounding, Span } from "./sounding.ts";

/**
 * Step from a count to the last index, used to stop the tonic range at eleven.
 * @hime5 fumx.keys.first
 */
const FIRST = 1;

/**
 * Zero weight that starts each pitch-class bin and stands in when a window has no spread.
 * @hime5 fumx.keys.none
 */
const NONE = 0;

/**
 * Number of pitch classes in an octave, the size of the key histogram.
 * @hime5 fumx.keys.octave
 */
const OCTAVE = 12;

/**
 * Exponent that squares each deviation when measuring the spread of a profile or histogram.
 * @hime5 fumx.keys.square
 */
const SQUARE = 2;

/**
 * Decimal places kept in a reported key correlation, so results stay stable and readable.
 * @hime5 fumx.keys.correlation-digits
 */
const CORRELATION_DIGITS = 3;

/**
 * Tonic name shown when a pitch class has no spelling in the tonic tables.
 * @hime5 fumx.keys.unknown-tonic
 */
const UNKNOWN = "?";

/**
 * Krumhansl-Kessler weights of how strongly each interval above the tonic belongs to a major key.
 * @hime5 fumx.keys.major-profile
 */
const MAJOR_PROFILE = {
  tonic: 6.35,
  minorSecond: 2.23,
  majorSecond: 3.48,
  minorThird: 2.33,
  majorThird: 4.38,
  fourth: 4.09,
  tritone: 2.52,
  fifth: 5.19,
  minorSixth: 2.39,
  majorSixth: 3.66,
  minorSeventh: 2.29,
  majorSeventh: 2.88,
};

/**
 * Krumhansl-Kessler weights of how strongly each interval above the tonic belongs to a minor key.
 * @hime5 fumx.keys.minor-profile
 */
const MINOR_PROFILE = {
  tonic: 6.33,
  minorSecond: 2.68,
  majorSecond: 3.52,
  minorThird: 5.38,
  majorThird: 2.6,
  fourth: 3.53,
  tritone: 2.54,
  fifth: 4.75,
  minorSixth: 3.98,
  majorSixth: 2.69,
  minorSeventh: 3.34,
  majorSeventh: 3.17,
};

/**
 * Conventional spelling of each pitch class when it is the tonic of a major key.
 * @hime5 fumx.keys.major-tonics
 */
const MAJOR_TONICS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/**
 * Conventional spelling of each pitch class when it is the tonic of a minor key.
 * @hime5 fumx.keys.minor-tonics
 */
const MINOR_TONICS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

/** Whether a detected key is major or minor. */
const ModeSchema = Schema.Literals(["major", "minor"]);

/** Major or minor quality of a detected key. */
type Mode = typeof ModeSchema.Type;

/**
 * First and last bar of a stretch of the song, shared by bar ranges and key spans.
 * @hime5 fumx.keys.bar-range-fields
 */
const barRangeFields = { fromBar: Schema.Int, toBar: Schema.Int };

/** Validates a stretch of bars that a key is estimated over. */
export const BarRangeSchema = Schema.Struct(barRangeFields);

/** Stretch of bars, from the first to the last, that a key is estimated over. */
export type BarRange = typeof BarRangeSchema.Type;

/** Validates the key estimated for a stretch of bars with its tonic, mode and fit. */
export const KeySpanSchema = Schema.Struct({
  ...barRangeFields,
  tonic: Schema.String,
  pitchClass: Schema.Int,
  mode: ModeSchema,
  correlation: Schema.Finite,
});

/** Key estimated for a stretch of bars, with how well the notes fit it. */
export type KeySpan = typeof KeySpanSchema.Type;

/** One possible key with its correlation to the notes, compared to pick the best. */
interface Candidate {
  readonly tonic: string;
  readonly pitchClass: number;
  readonly mode: Mode;
  readonly correlation: number;
}

/** Folds a MIDI note number into its position within the octave, also for negative numbers. */
const pitchClassOf = (midi: number): number => ((midi % OCTAVE) + OCTAVE) % OCTAVE;

/** Adds how long a note sounds within a window to the bin of its pitch class. */
const addWeight =
  (window: Span) =>
  (weights: readonly number[], note: Sounding): readonly number[] => {
    const share = overlapOf(note)(window);
    const pitchClass = pitchClassOf(note.midi);
    return pipe(
      weights,
      Arr.map((weight, index) => {
        if (index === pitchClass) {
          return weight + share;
        }
        return weight;
      }),
    );
  };

/** Totals how long each pitch class sounds within a window, the input to key finding. */
const histogramOf =
  (window: Span) =>
  (notes: readonly Sounding[]): readonly number[] =>
    Arr.reduce(
      notes,
      Arr.makeBy(OCTAVE, () => NONE),
      addWeight(window),
    );

/** Sums two numbers, used as the reducer for totals. */
const add = (sum: number, value: number): number => sum + value;

/** Totals a list of numbers. */
const sumOf = (values: readonly number[]): number => Arr.reduce(values, NONE, add);

/** Averages a list of numbers. */
const meanOf = (values: readonly number[]): number => sumOf(values) / values.length;

/** Square root of the summed squared deviations, the denominator of a Pearson correlation. */
const spreadOf = (values: readonly number[]): number => {
  const center = meanOf(values);
  const squares = pipe(
    values,
    Arr.map((value) => (value - center) ** SQUARE),
  );
  return Math.sqrt(sumOf(squares));
};

/**
 * Pearson correlation between a key profile and a pitch-class histogram, zero when either is flat.
 */
const correlationOf =
  (profile: readonly number[]) =>
  (histogram: readonly number[]): number => {
    const histogramMean = meanOf(histogram);
    const profileMean = meanOf(profile);
    const covariance = sumOf(
      pipe(
        Arr.zip(histogram, profile),
        Arr.map(([weight, expected]) => (weight - histogramMean) * (expected - profileMean)),
      ),
    );
    const scale = spreadOf(histogram) * spreadOf(profile);
    if (scale === NONE) {
      return NONE;
    }
    return covariance / scale;
  };

/** Shifts a key profile so that its tonic weight lands on the given pitch class. */
const rotated =
  (tonic: number) =>
  (profile: Readonly<Record<string, number>>): readonly number[] => {
    const weights = Record.values(profile);
    return Arr.makeBy(OCTAVE, (index) => weights[(index - tonic + OCTAVE) % OCTAVE] ?? NONE);
  };

/** Scores the major and minor key on one tonic against the histogram. */
const candidatesAt =
  (histogram: readonly number[]) =>
  (tonic: number): readonly Candidate[] => [
    {
      tonic: MAJOR_TONICS[tonic] ?? UNKNOWN,
      pitchClass: tonic,
      mode: "major",
      correlation: correlationOf(rotated(tonic)(MAJOR_PROFILE))(histogram),
    },
    {
      tonic: MINOR_TONICS[tonic] ?? UNKNOWN,
      pitchClass: tonic,
      mode: "minor",
      correlation: correlationOf(rotated(tonic)(MINOR_PROFILE))(histogram),
    },
  ];

/** Orders key candidates from the best fit to the worst. */
const byCorrelation = Order.flip(
  Order.mapInput(Order.Number, (candidate: Candidate) => candidate.correlation),
);

/** Finds the tick where a bar starts or ends, so a bar range becomes a time window. */
const edgeOf =
  (song: Song) =>
  (index: number, end: boolean): number =>
    pipe(
      song.bars,
      Arr.findFirst((bar) => bar.index === index),
      Option.match({
        onNone: () => NONE,
        onSome: (bar) => bar.start + Number(end) * bar.length,
      }),
    );

/**
 * Estimates the key of a stretch of bars with the Krumhansl-Schmuckler algorithm, or nothing when
 * it is silent.
 */
export const keyIn =
  (song: Song) =>
  (range: BarRange): Option.Option<KeySpan> => {
    const edge = edgeOf(song);
    const histogram = histogramOf({
      start: edge(range.fromBar, false),
      end: edge(range.toBar, true),
    })(soundingsOf(song));
    const silent = pipe(
      histogram,
      Arr.every((weight) => weight === NONE),
    );
    if (silent) {
      return Option.none();
    }
    const candidates = pipe(Arr.range(NONE, OCTAVE - FIRST), Arr.flatMap(candidatesAt(histogram)));
    return pipe(
      Arr.sort(candidates, byCorrelation),
      Arr.head,
      Option.map((best) => ({
        fromBar: range.fromBar,
        toBar: range.toBar,
        tonic: best.tonic,
        pitchClass: best.pitchClass,
        mode: best.mode,
        correlation: Num.round(best.correlation, CORRELATION_DIGITS),
      })),
    );
  };
