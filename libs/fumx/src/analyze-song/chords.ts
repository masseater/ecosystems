import { Array as Arr, Option, Order, Schema, pipe } from "effect";
import { Chord } from "tonal";

import type { Song } from "#/song/index.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

import { overlapOf, positionOf, soundingsOf } from "./sounding.ts";
import type { Sounding, Span } from "./sounding.ts";

/**
 * Step to the next beat, used to end a beat window and to drop the last merged span.
 * @hime5 fumx.chords.first
 */
const FIRST = 1;

/**
 * Fraction of a beat a note must sound to count toward that beat's chord.
 * @hime5 fumx.chords.held-share
 */
const HELD_SHARE = 0.25;

/**
 * Chord symbol shown when no chord name matches the held notes.
 * @hime5 fumx.chords.unknown-symbol
 */
const UNKNOWN = "?";

/** Validates a place in the song as a bar and an offset within it. */
const PositionSchema = Schema.Struct({ bar: Schema.Int, offset: Schema.String });

/** Validates a chord that holds over consecutive beats, with its place, ticks, symbol and notes. */
export const ChordSpanSchema = Schema.Struct({
  from: PositionSchema,
  to: PositionSchema,
  start: Schema.Int,
  end: Schema.Int,
  symbol: Schema.String,
  notes: Schema.Array(Schema.String),
});

/** Chord that holds over consecutive beats, as the analysis reports it. */
export type ChordSpan = typeof ChordSpanSchema.Type;

/** Chord found in one beat window or merged over several, before positions are attached. */
interface BeatChord extends Span {
  readonly symbol: string;
  readonly notes: readonly string[];
}

/** Tells whether a note sounds long enough in a beat to belong to its chord. */
const heldIn =
  (window: Span) =>
  (note: Sounding): boolean =>
    overlapOf(note)(window) >= (window.end - window.start) * HELD_SHARE;

/** Tells whether a note plays a bass or harmony role, the parts that define a chord. */
const isHarmonic = (note: Sounding): boolean =>
  Option.exists(note.role, (role) => role === "bass" || role === "harmony");

/**
 * Semitones in an octave, used to tell notes of the same pitch class apart from others.
 * @hime5 fumx.chords.octave
 */
const OCTAVE = 12;

/**
 * Remainder of an interval that is a whole number of octaves.
 * @hime5 fumx.chords.unison
 */
const UNISON = 0;

/** Tells whether two MIDI notes differ only by octaves. */
const samePitchClass = (left: number, right: number): boolean => (left - right) % OCTAVE === UNISON;

/** Orders notes from low to high, so the bass note comes first in a chord. */
const byMidi = Order.mapInput(Order.Number, (note: Sounding) => note.midi);

/** Keeps the bass and harmony notes when there are any, falling back to every held note. */
const harmonicOrAll = (held: readonly Sounding[]): readonly Sounding[] => {
  const harmonic = pipe(held, Arr.filter(isHarmonic));
  if (Arr.isReadonlyArrayNonEmpty(harmonic)) {
    return harmonic;
  }
  return held;
};

/** Names the distinct pitch classes held in a beat, lowest first, as chord input. */
const chordNotesIn =
  (notes: readonly Sounding[]) =>
  (window: Span): readonly string[] =>
    pipe(
      notes,
      Arr.filter(heldIn(window)),
      harmonicOrAll,
      (held) => Arr.sort(held, byMidi),
      Arr.dedupeWith((left, right) => samePitchClass(left.midi, right.midi)),
      Arr.map((note) => note.pitchClass),
    );

/** Tells whether a chord symbol consists of exactly the held notes. */
const spells =
  (notes: readonly string[]) =>
  (symbol: string): boolean => {
    const spelled = Chord.get(symbol).notes;
    return (
      spelled.length === notes.length &&
      pipe(
        spelled,
        Arr.every((note) => Arr.contains(notes, note)),
      )
    );
  };

/** Picks the chord name that spells the held notes exactly, else the first guess. */
const symbolOf = (notes: readonly string[]): string => {
  const candidates = Chord.detect(Arr.copy(notes));
  return pipe(
    candidates,
    Arr.findFirst(spells(notes)),
    Option.orElse(() => Arr.head(candidates)),
    Option.getOrElse(() => UNKNOWN),
  );
};

/** Splits every bar into one tick window per beat of its meter. */
const beatWindowsOf = (song: Song): readonly Span[] =>
  pipe(
    song.bars,
    Arr.flatMap((bar) => {
      const beat = TICKS_PER_WHOLE / bar.meter.denominator;
      return Arr.makeBy(bar.meter.numerator, (index) => ({
        start: bar.start + index * beat,
        end: bar.start + (index + FIRST) * beat,
      }));
    }),
  );

/** Merges a beat into the previous span when it continues the same chord without a gap. */
const extend = (spans: readonly BeatChord[], beat: BeatChord): readonly BeatChord[] =>
  Option.match(Arr.last(spans), {
    onNone: () => [beat],
    onSome: (last) => {
      if (last.symbol !== beat.symbol || last.end !== beat.start) {
        return [...spans, beat];
      }
      return [...Arr.dropRight(spans, FIRST), { ...last, end: beat.end }];
    },
  });

/** Finds the chord held in one beat window, or nothing when no note is held. */
const beatChordOf =
  (notes: readonly Sounding[]) =>
  (window: Span): Option.Option<BeatChord> => {
    const held = chordNotesIn(notes)(window);
    if (!Arr.isReadonlyArrayNonEmpty(held)) {
      return Option.none();
    }
    return Option.some({ ...window, notes: held, symbol: symbolOf(held) });
  };

/** Reads the chord progression of a song beat by beat, merging repeated chords into spans. */
export const chordsOf = (song: Song): readonly ChordSpan[] => {
  const notes = soundingsOf(song);
  const beats = pipe(beatWindowsOf(song), Arr.map(beatChordOf(notes)), Arr.getSomes);
  const at = positionOf(song);
  return pipe(
    Arr.reduce(beats, [] as readonly BeatChord[], extend),
    Arr.map((span) => ({
      from: at(span.start),
      to: at(span.end),
      start: span.start,
      end: span.end,
      symbol: span.symbol,
      notes: span.notes,
    })),
  );
};
