import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

import type { From } from "#/from.ts";

import type { Part, TimelineNote } from "./events.ts";
import { DRUM_CHANNEL } from "./general-midi.ts";

/**
 * End assumed for a line that holds no group yet, so any group fits into it.
 * @hime5 fumx.groups.none
 */
const NONE = 0;

/**
 * Step back to the previous group when deciding whether a group leads its start tick and takes the
 * lyric.
 * @hime5 fumx.groups.next
 */
const NEXT = 1;

/** Tells whether a part plays on the General MIDI percussion channel. */
export const isDrumPart: From<Part, boolean> = (part) => part.channel === DRUM_CHANNEL;

/** Notes struck and released together with the same velocities, written as one note or chord. */
export interface Group {
  readonly start: number;
  readonly end: number;
  readonly midis: readonly number[];
  readonly velocity: number;
  readonly release: number;
  readonly lyric: Option.Option<string>;
}

/** Groups that follow each other without overlapping, written as one voice line. */
export type Line = readonly Group[];

/** Key shared by notes that start, end and strike alike, so they join one chord. */
const chordKeyOf: From<TimelineNote, string> = (note) =>
  `${String(note.tick)}:${String(note.end)}:${String(note.velocity)}:${String(note.release)}`;

/** Builds a group from notes that sound together, taking timing and velocities from the first. */
const groupOf: From<readonly TimelineNote[], Option.Option<Group>> = (notes) =>
  pipe(
    Arr.head(notes),
    Option.map((first) => ({
      start: first.tick,
      end: first.end,
      midis: pipe(
        notes,
        Arr.map((note) => note.midi),
      ),
      velocity: first.velocity,
      release: first.release,
      lyric: Option.none(),
    })),
  );

/** Splits a chord into layers so a pitch struck twice at once lands in separate groups. */
const stackedOf: From<readonly TimelineNote[], readonly (readonly TimelineNote[])[]> = (chord) =>
  pipe(
    chord,
    Arr.map((note, index) => ({
      note,
      layer: pipe(
        Arr.take(chord, index),
        Arr.countBy((earlier) => earlier.midi === note.midi),
      ),
    })),
    Arr.groupBy(({ layer }) => String(layer)),
    Rec.values,
    Arr.map((layer) =>
      pipe(
        layer,
        Arr.map(({ note }) => note),
      ),
    ),
  );

/** Gathers a part's notes into chords, keeping each drum hit on its own. */
const chordsOf: From<Part, readonly (readonly TimelineNote[])[]> = (part) => {
  if (isDrumPart(part)) {
    return pipe(
      part.notes,
      Arr.map((note) => [note]),
    );
  }
  return pipe(part.notes, Arr.groupBy(chordKeyOf), Rec.values, Arr.flatMap(stackedOf));
};

/** Ordering of groups by start time, with longer groups first when they start together. */
const byStartThenLonger = Order.combine(
  Order.mapInput(Order.Number, (group: Group) => group.start),
  Order.mapInput(Order.flip(Order.Number), (group: Group) => group.end),
);

/** Attaches each lyric to the first group starting at its tick. */
const withLyrics =
  (part: Part): From<readonly Group[], readonly Group[]> =>
  (groups) =>
    pipe(
      groups,
      Arr.map((group, index) => {
        const leads = pipe(
          Arr.get(groups, index - NEXT),
          Option.match({
            onNone: () => true,
            onSome: (previous) => previous.start !== group.start,
          }),
        );
        const lyric = pipe(
          Arr.findFirst(part.lyrics, (candidate) => candidate.tick === group.start),
          Option.filter(() => leads),
          Option.map((found) => found.text),
        );
        return { ...group, lyric };
      }),
    );

/** Turns a part's notes into sorted groups with their lyrics. */
export const groupsOf: From<Part, readonly Group[]> = (part) => {
  const groups = pipe(chordsOf(part), Arr.map(groupOf), Arr.getSomes);
  return withLyrics(part)(Arr.sort(groups, byStartThenLonger));
};

/** Tick at which the last group of a line ends, or zero for an empty line. */
const endOfLine: From<Line, number> = (line) =>
  Option.match(Arr.last(line), { onNone: () => NONE, onSome: (group) => group.end });

/** Puts a group into the first line that is free by its start, opening a new line otherwise. */
const placeGroup = (lines: readonly Line[], group: Group): readonly Line[] =>
  Option.match(
    Arr.findFirstIndex(lines, (line) => endOfLine(line) <= group.start),
    {
      onNone: () => [...lines, [group]],
      onSome: (index) =>
        pipe(
          lines,
          Arr.map((line, position): Line => {
            if (position === index) {
              return [...line, group];
            }
            return line;
          }),
        ),
    },
  );

/** Packs groups into as few non-overlapping voice lines as possible. */
export const linesOf: From<readonly Group[], readonly Line[]> = (groups) =>
  Arr.reduce(groups, [] as readonly Line[], placeGroup);
