import {
  Array as Arr,
  Boolean as Bool,
  Number as Num,
  Option,
  Order,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { Chord, Note } from "tonal";

import { chordOf, degreeOf } from "#/presets/degrees.ts";
import type { ReadChord } from "#/presets/degrees.ts";

/**
 * Number of semitones in an octave, one candidate major key per pitch class.
 * @hime5 fumx.chordonomicon.pitch-classes
 */
const PITCH_CLASSES = 12;

/**
 * Pitch class C, assumed as the tonic when a song's first chord has no readable root.
 * @hime5 fumx.chordonomicon.default-tonic
 */
const DEFAULT_TONIC = 0;

/**
 * Section markers such as verse or chorus in Chordonomicon chord strings, which are skipped.
 * @hime5 fumx.chordonomicon.section-marker
 */
const SECTION = /^<[^>]+>$/u;

/**
 * Splits a Chordonomicon chord symbol into root letter, accidental and quality, ignoring a slash
 * bass.
 * @hime5 fumx.chordonomicon.chord-spelling
 */
const SPELLING = /^(?<root>[A-G])(?<accidental>s|b)?(?<rest>[^/]*)/u;

/**
 * Maps Chordonomicon's letter accidentals to the sharp and flat signs tonal reads.
 * @hime5 fumx.chordonomicon.accidentals
 */
const ACCIDENTALS: Readonly<Record<string, string>> = Rec.fromEntries([
  ["s", "#"],
  ["b", "b"],
]);

/**
 * Scale-degree chords native to a major key, counted to choose the key a song fits best.
 * @hime5 fumx.chordonomicon.diatonic-degrees
 */
const DIATONIC: ReadonlySet<string> = new Set([
  "I",
  "IM7",
  "IIm",
  "IIm7",
  "IIIm",
  "IIIm7",
  "IV",
  "IVM7",
  "V",
  "V7",
  "VIm",
  "VIm7",
  "VIIdim",
  "VIIm7b5",
]);

/** Rewrites matched chord symbol parts into tonal's spelling. */
const spelled = (groups: Readonly<Record<string, string | undefined>>): string => {
  const group = (name: string): string =>
    pipe(
      Option.fromNullishOr(groups[name]),
      Option.getOrElse(() => ""),
    );
  const accidental = pipe(
    Rec.get(ACCIDENTALS, group("accidental")),
    Option.getOrElse(() => ""),
  );
  const rest = pipe(group("rest"), Str.replace(/^min/u, "m"));
  return `${group("root")}${accidental}${rest}`;
};

/**
 * Converts a Chordonomicon chord symbol into one tonal can read, leaving unknown symbols unchanged.
 */
export const symbolOf = (symbol: string): string =>
  pipe(
    Option.fromNullishOr(SPELLING.exec(symbol)),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.match({ onNone: () => symbol, onSome: spelled }),
  );

/** What a chord symbol yields: its root pitch class and the chord as degrees code reads it. */
interface Reading {
  readonly root: Option.Option<number>;
  readonly chord: Option.Option<ReadChord>;
}

/** Reads a chord symbol with tonal, rejecting symbols it does not know. */
const readOnce = (symbol: string): Option.Option<Reading> =>
  pipe(
    Chord.get(symbol),
    Option.liftPredicate((chord) => !chord.empty),
    Option.map((chord) => ({
      root: Option.fromNullishOr(Note.chroma(chord.tonic ?? "")),
      chord: chordOf(symbol),
    })),
  );

/**
 * Memo of chord symbol readings, since the corpus repeats the same symbols across many songs.
 * @hime5 fumx.chordonomicon.readings-cache
 */
const readings = new Map<string, Option.Option<Reading>>();

/** Reads a chord symbol once and reuses the result. */
const read = (symbol: string): Option.Option<Reading> =>
  readings.getOrInsertComputed(symbol, readOnce);

/** A major key candidate identified by its tonic pitch class. */
interface MajorKey {
  readonly pitchClass: number;
  readonly mode: "major";
}

/** Degree tokens of a song's chords as heard in one candidate key. */
interface Fit {
  readonly key: MajorKey;
  readonly tokens: readonly string[];
}

/**
 * The twelve major keys tried when guessing a song's key.
 * @hime5 fumx.chordonomicon.major-keys
 */
const majorKeys: readonly MajorKey[] = Arr.makeBy(PITCH_CLASSES, (pitchClass) => ({
  pitchClass,
  mode: "major",
}));

/** Names a song's chords as scale degrees in a given key, dropping chords that have none. */
const tokensIn =
  (chords: readonly ReadChord[]) =>
  (key: MajorKey): readonly string[] =>
    pipe(chords, Arr.map(degreeOf(key)), Arr.getSomes);

/** Counts how many degree tokens are diatonic, the measure of how well a key fits. */
const fitOf = (tokens: readonly string[]): number =>
  Arr.countBy(tokens, (token) => DIATONIC.has(token));

/**
 * Turns a Chordonomicon chord string into degree tokens in the best-fitting major key, preferring
 * the first chord's root on ties.
 */
export const tokensOf = (chords: string): readonly string[] => {
  const symbols = pipe(
    chords,
    Str.split(" "),
    Arr.filter((word) => word !== "" && !SECTION.test(word)),
    Arr.map((word) => read(symbolOf(word))),
    Arr.getSomes,
  );
  const tonic = pipe(
    Arr.head(symbols),
    Option.flatMap((reading) => reading.root),
    Option.getOrElse(() => DEFAULT_TONIC),
  );
  const known = pipe(
    symbols,
    Arr.map((reading) => reading.chord),
    Arr.getSomes,
  );
  const fits = pipe(
    majorKeys,
    Arr.map((key): Fit => ({ key, tokens: tokensIn(known)(key) })),
  );
  const byFit = Order.combine(
    Order.mapInput(Num.Order, (fit: Fit) => -fitOf(fit.tokens)),
    Order.mapInput(Bool.Order, (fit: Fit) => fit.key.pitchClass !== tonic),
  );
  return pipe(
    Arr.head(Arr.sort(fits, byFit)),
    Option.map((fit) => fit.tokens),
    Option.getOrElse((): readonly string[] => []),
    Arr.dedupeAdjacent,
  );
};
