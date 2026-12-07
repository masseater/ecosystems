import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Midi } from "tonal";

import type { From } from "#/from.ts";
import { fractionOf } from "#/ticks.ts";

/**
 * Zero length, at which no rest is written and a duration is spelled 0/1.
 * @hime5 fumx.cells.none
 */
const NONE = 0;

/**
 * Maximum MIDI velocity, the denominator that turns a velocity into a 0 to 1 share.
 * @hime5 fumx.cells.full-velocity
 */
const FULL = 127;

/**
 * Fraction digits kept when writing a velocity share.
 * @hime5 fumx.cells.share-decimals
 */
const SHARE_DECIMALS = 3;

/**
 * Fraction digits kept when writing a bend in semitones, enough to hide floating point noise.
 * @hime5 fumx.cells.semitone-decimals
 */
const SEMITONE_DECIMALS = 12;

/**
 * Count of trailing cells replaced when two rests in a row are merged.
 * @hime5 fumx.cells.last
 */
const LAST = 1;

/** One timed entry of a fumx line: a note, chord, rest or value with its length and attributes. */
export interface Cell {
  readonly head: string;
  readonly attributes: readonly string[];
  readonly length: number;
}

/** Writes a length in ticks as the fraction fumx uses for durations. */
export const durationText: From<number, string> = (length) => {
  if (length === NONE) {
    return "0/1";
  }
  return fractionOf(length);
};

/** Makes a silent entry lasting a given number of ticks. */
export const restCell: From<number, Cell> = (length) => ({ head: "rest", attributes: [], length });

/** Makes a rest for a gap, or none when the gap is empty. */
export const restsOf: From<number, readonly Cell[]> = (length) => {
  if (length > NONE) {
    return [restCell(length)];
  }
  return [];
};

/** Tells whether an entry is silence. */
const isRest: From<Cell, boolean> = (cell) => cell.head === "rest";

/** Appends an entry to a line, joining it to a preceding rest when both are silent. */
const mergeRests = (merged: readonly Cell[], cell: Cell): readonly Cell[] =>
  pipe(
    Arr.last(merged),
    Option.filter((previous) => isRest(previous) && isRest(cell)),
    Option.match({
      onNone: () => [...merged, cell],
      onSome: (previous) => [
        ...Arr.dropRight(merged, LAST),
        restCell(previous.length + cell.length),
      ],
    }),
  );

/**
 * Empty starting point for merging the entries of a line.
 * @hime5 fumx.cells.no-cells
 */
const NO_CELLS: readonly Cell[] = [];

/** Writes one entry as its head, duration and attributes. */
const cellText: From<Cell, string> = (cell) =>
  Arr.join([cell.head, durationText(cell.length), ...cell.attributes], " ");

/** Writes a line's entries separated by commas, merging adjacent rests first. */
export const cellsText: From<readonly Cell[], string> = (cells) =>
  pipe(Arr.reduce(cells, NO_CELLS, mergeRests), Arr.map(cellText), Arr.join(", "));

/** Writes text as a fumx string literal, escaping backslashes, quotes and control characters. */
export const quoted: From<string, string> = (text) =>
  `"${pipe(
    text,
    Str.replaceAll("\\", String.raw`\\`),
    Str.replaceAll('"', String.raw`\"`),
    Str.replaceAll("\n", String.raw`\n`),
    Str.replaceAll("\r", String.raw`\r`),
    Str.replaceAll("\t", String.raw`\t`),
  )}"`;

/** Writes a 0 to 127 MIDI value as a share of the maximum. */
export const shareText: From<number, string> = (value) =>
  String(Number((value / FULL).toFixed(SHARE_DECIMALS)));

/** Writes a pitch bend amount in semitones, signed with a plus when positive. */
export const semitoneText: From<number, string> = (value) => {
  const text = String(Number(value.toFixed(SEMITONE_DECIMALS)));
  if (value > NONE) {
    return `+${text}st`;
  }
  return `${text}st`;
};

/** Writes a MIDI note number as a note name with sharps. */
export const pitchText: From<number, string> = (midi) =>
  Midi.midiToNoteName(midi, { sharps: true });
