import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Note as TonalNote } from "tonal";

import type { Note, Role, Song } from "#/song/index.ts";
import { fractionOf } from "#/ticks.ts";

/**
 * Overlap reported when two time ranges do not meet.
 * @hime5 fumx.sounding.none
 */
const NONE = 0;

/**
 * Bar reported for a tick before the first bar starts.
 * @hime5 fumx.sounding.first-bar
 */
const FIRST = 1;

/** Range of ticks a sound occupies, from start up to end. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * A note as heard: its track, source position, bar, role, pitch and the ticks it actually sounds
 * for after the gate.
 */
export interface Sounding extends Span {
  readonly track: string;
  readonly line: number;
  readonly column: number;
  readonly bar: number;
  readonly role: Option.Option<Role>;
  readonly midi: number;
  readonly spelling: string;
  readonly pitchClass: string;
}

/**
 * Microtonal cents suffix of a written spelling, removed before reading the pitch class.
 * @hime5 fumx.sounding.cents
 */
const CENTS = /[+-]\d+c$/u;

/** Pitch class of a note as written, falling back to the one implied by its MIDI number. */
const pitchClassOf = (note: Note): string => {
  const written = TonalNote.pitchClass(Str.replace(CENTS, "")(note.spelling));
  if (Str.isNonEmpty(written)) {
    return written;
  }
  return TonalNote.pitchClass(TonalNote.fromMidi(note.midi));
};

/** Number of ticks two ranges share, used to weigh how much notes sound together. */
export const overlapOf =
  (left: Span) =>
  (right: Span): number =>
    Math.max(NONE, Math.min(left.end, right.end) - Math.max(left.start, right.start));

/** Notes of unmuted tracks as they actually sound, for harmonic analysis. */
export const soundingsOf = (song: Song): readonly Sounding[] => {
  const audible = pipe(
    song.tracks,
    Arr.filter((track) => !track.mixer.muted),
  );
  return pipe(
    song.notes,
    Arr.flatMap((note) =>
      pipe(
        audible,
        Arr.findFirst((track) => track.name === note.track),
        Option.map((track) => ({
          track: note.track,
          line: note.sourceLine,
          column: note.sourceColumn,
          bar: note.bar,
          role: track.role,
          midi: note.midi,
          spelling: note.spelling,
          pitchClass: pitchClassOf(note),
          start: note.start,
          end: note.start + Math.round(note.length * note.gate),
        })),
        Option.toArray,
      ),
    ),
  );
};

/** Bar and offset within it at which a tick falls, for reporting findings in musical terms. */
export const positionOf =
  (song: Song) =>
  (tick: number): { readonly bar: number; readonly offset: string } =>
    pipe(
      song.bars,
      Arr.findLast((bar) => bar.start <= tick),
      Option.match({
        onNone: () => ({ bar: FIRST, offset: fractionOf(tick) }),
        onSome: (bar) => ({ bar: bar.index, offset: fractionOf(tick - bar.start) }),
      }),
    );
