import { Array as Arr, Predicate, pipe } from "effect";

import type { Edit, Hit, Note, Slice, Song } from "#/song/index.ts";
import { isBar } from "#generated/langium/ast.ts";
import type { Song as SongNode } from "#generated/langium/ast.ts";

import { barsOfSong } from "./bars.ts";
import type { PlacedItem } from "./bars.ts";
import { declarationsOf } from "./declarations.ts";
import { clashProblemsOf, importedOf, withImported } from "./imports.ts";
import { automationsProblemsOf } from "./mixer.ts";
import { problemAt } from "./problem.ts";
import type { Compiled, From, Problem } from "./problem.ts";
import { programOf } from "./program.ts";
import { joined, tieChains } from "./ties.ts";

/** Any event a voice line can hold once placed in a bar, such as a note, hit, slice or edit. */
type Item = PlacedItem["item"];

/** Placed event that plays a pitched note. */
type NoteItem = Extract<Item, { readonly kind: "note" }>;

/** Placed event narrowed to one kind of item, so each kind can be turned into its song field. */
type PlacedOf<Kind extends Item["kind"]> = PlacedItem & {
  readonly item: Extract<Item, { readonly kind: Kind }>;
};

/** Placed event that plays a pitched note, before ties are joined. */
type PlacedNote = PlacedOf<"note">;

/** Position and timing fields shared by every event in a compiled song. */
type Timed = Pick<
  Note,
  | "track"
  | "line"
  | "sourceLine"
  | "sourceColumn"
  | "bar"
  | "offset"
  | "start"
  | "length"
  | "nudgeMilliseconds"
  | "nudgeSeconds"
>;

/**
 * Copies the track, source position, bar and timing of a placed event into the fields every song
 * event carries.
 */
const timedOf: From<PlacedItem, Timed> = (placed) => ({
  track: placed.track,
  line: placed.line,
  sourceLine: placed.item.sourceLine,
  sourceColumn: placed.item.sourceColumn,
  bar: placed.bar,
  offset: placed.item.offset,
  start: placed.start,
  length: placed.item.length,
  nudgeMilliseconds: placed.item.nudgeMilliseconds,
  nudgeSeconds: placed.item.nudgeSeconds,
});

/** Turns a placed note event into a song note with its pitch, velocity, gate and expression. */
const noteOf: From<PlacedNote, Note> = (placed) => {
  const {
    midi,
    cents,
    spelling,
    velocity,
    releaseVelocity,
    gate,
    articulation,
    lyric,
    bend,
    params,
    args,
  }: NoteItem = placed.item;
  return {
    ...timedOf(placed),
    midi,
    cents,
    spelling,
    velocity,
    releaseVelocity,
    gate,
    articulation,
    lyric,
    bend,
    params,
    args,
  };
};

/**
 * Joins a note with the note tied to it, weighting the gate so only the last note's release is
 * shortened.
 */
const gateJoined: From<readonly [Note, Note], Note> = ([head, tail]) => {
  const length = head.length + tail.length;
  return { ...joined([head, tail]), gate: (head.length + tail.length * tail.gate) / length };
};

/**
 * Joins notes on the same track and pitch that are tied across positions into single longer notes.
 */
const tieNotes = tieChains<PlacedNote, Note>({
  identity: (note) => `${note.track}:${String(note.item.midi)}`,
  valueOf: (note) => noteOf(note),
  join: gateJoined,
});

/** Refinement that keeps placed events of one kind. */
const isKind =
  <Kind extends Item["kind"]>(kind: Kind): Predicate.Refinement<PlacedItem, PlacedOf<Kind>> =>
  (placed): placed is PlacedOf<Kind> =>
    placed.item.kind === kind;

/** Turns a placed drum hit into a song hit with its voice, velocity and expression. */
const hitOf: From<PlacedOf<"hit">, Hit> = (placed) => {
  const { voice, velocity, releaseVelocity, bend, params, args } = placed.item;
  return { ...timedOf(placed), voice, velocity, releaseVelocity, bend, params, args };
};

/** Joins drum hits on the same track and voice that are tied into single longer hits. */
const tieHits = tieChains<PlacedOf<"hit">, Hit>({
  identity: (hit) => `${hit.track}:${hit.item.voice}`,
  valueOf: hitOf,
  join: joined,
});

/** Turns a placed sample slice event into a song slice. */
const sliceOf: From<PlacedOf<"slice">, Slice> = (placed) => {
  const { sample, index, velocity, params } = placed.item;
  return { ...timedOf(placed), sample, index, velocity, params };
};

/** Turns a placed audio edit event, such as a stutter or cut, into a song edit. */
const editOf: From<PlacedOf<"edit">, Edit> = (placed) => {
  const { edit, every, fadeMilliseconds } = placed.item;
  return { ...timedOf(placed), edit, every, fadeMilliseconds };
};

/** Reports a file that writes bars without declaring a song title. */
const titleProblemsOf: From<SongNode, readonly Problem[]> = (song) => {
  const hasBars = pipe(
    song.body,
    Arr.some((statement) => isBar(statement)),
  );
  if (!Predicate.isString(song.title) && hasBars) {
    return [problemAt(song)("bars")('小節を書くファイルには song "題名" を書きます')];
  }
  return [];
};

/**
 * Reads a parsed song file into the song data model, merging imports, evaluating the program,
 * placing bars and joining ties, along with every problem found.
 */
export const compileSong: From<SongNode, Compiled<Song>> = (song) => {
  const declarations = declarationsOf(song.declarations);
  const merged = withImported(importedOf(song))(declarations.value);
  const program = programOf(song);
  const bars = barsOfSong(merged.kits)(program.value);
  const placed = pipe(
    bars.value,
    Arr.flatMap((bar) => bar.items),
  );
  const notes = pipe(placed, Arr.filter(isKind("note")));
  const tied = tieNotes(notes);
  const hitItems = pipe(placed, Arr.filter(isKind("hit")));
  const hits = tieHits(hitItems);
  return {
    value: {
      title: song.title ?? "",
      ...merged,
      bars: pipe(
        bars.value,
        Arr.map((bar) => bar.bar),
      ),
      notes: tied.values,
      hits: hits.values,
      slices: pipe(placed, Arr.filter(isKind("slice")), Arr.map(sliceOf)),
      edits: pipe(placed, Arr.filter(isKind("edit")), Arr.map(editOf)),
      automations: pipe(
        bars.value,
        Arr.flatMap((bar) => bar.automations),
      ),
      controls: pipe(
        bars.value,
        Arr.flatMap((bar) => bar.controls),
      ),
    },
    problems: [
      ...declarations.problems,
      ...bars.problems,
      ...tied.problems,
      ...hits.problems,
      ...automationsProblemsOf(program.value),
      ...clashProblemsOf(song),
      ...titleProblemsOf(song),
      ...program.problems,
    ],
  };
};
