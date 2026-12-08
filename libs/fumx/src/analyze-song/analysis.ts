import { Array as Arr, Option, Schema, pipe } from "effect";

import type { Song } from "#/song/index.ts";

import { ChordSpanSchema, chordsOf } from "./chords.ts";
import { BarRangeSchema, KeySpanSchema, keyIn } from "./keys.ts";
import type { BarRange } from "./keys.ts";
import { repeatsOf } from "./repeats.ts";

/**
 * One-based number of the opening bar, also used to turn zero-based phrase numbers into bar
 * numbers.
 * @hime5 fumx.analysis.first
 */
const FIRST = 1;

/**
 * Bar count of an empty song, which has nothing to analyze.
 * @hime5 fumx.analysis.none
 */
const NONE = 0;

/**
 * Bars in a phrase when a song is split into phrases for key detection.
 * @hime5 fumx.analysis.phrase-bars
 */
const PHRASE_BARS = 4;

/** Harmonic analysis of a song: bar count, overall and local keys, chords and repeated sections. */
export const AnalysisSchema = Schema.Struct({
  bars: Schema.Int,
  key: Schema.OptionFromNullOr(KeySpanSchema),
  keys: Schema.Array(KeySpanSchema),
  chords: Schema.Array(ChordSpanSchema),
  repeats: Schema.Array(BarRangeSchema),
});

/** Harmonic analysis of a song with its keys, chords and repeats. */
export type Analysis = typeof AnalysisSchema.Type;

/** Splits a song's bars into consecutive four-bar phrases, the last one possibly shorter. */
const phrasesOf = (bars: number): readonly BarRange[] =>
  Arr.makeBy(Math.ceil(bars / PHRASE_BARS), (phrase) => ({
    fromBar: phrase * PHRASE_BARS + FIRST,
    toBar: Math.min(bars, (phrase + FIRST) * PHRASE_BARS),
  }));

/** Finds the keys, chords and repeated sections of a song from the notes that sound. */
export const analyze = (song: Song): Analysis => {
  const bars = song.bars.length;
  if (bars === NONE) {
    return { bars, key: Option.none(), keys: [], chords: [], repeats: [] };
  }
  return {
    bars,
    key: keyIn(song)({ fromBar: FIRST, toBar: bars }),
    keys: pipe(phrasesOf(bars), Arr.map(keyIn(song)), Arr.getSomes),
    chords: chordsOf(song),
    repeats: repeatsOf(song),
  };
};
