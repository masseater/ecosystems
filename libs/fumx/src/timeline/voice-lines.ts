import { Array as Arr, Option, Order, pipe } from "effect";

import type { From } from "#/from.ts";

import { cellsText, pitchText, quoted, restsOf, shareText } from "./cells.ts";
import type { Cell } from "./cells.ts";
import type { Group, Line } from "./groups.ts";
import { endOfSpan } from "./layout.ts";
import type { Span } from "./layout.ts";
import type { Plan, PlannedPart } from "./plan.ts";

/**
 * Maximum MIDI velocity, at which no vel attribute is written.
 * @hime5 fumx.voice-lines.full-velocity
 */
const FULL = 127;

/**
 * Release velocity assumed when a note gives none, so the off attribute is written only when it
 * differs.
 * @hime5 fumx.voice-lines.default-release
 */
const DEFAULT_RELEASE = 64;

/**
 * Count of pitches written bare, without chord brackets.
 * @hime5 fumx.voice-lines.single-pitch
 */
const SINGLE = 1;

/** The slice of a note group that falls inside one bar. */
interface Segment {
  readonly group: Group;
  readonly start: number;
  readonly end: number;
}

/** A written voice line and whether it carries on a note tied from an earlier bar. */
interface VoiceText {
  readonly text: string;
  readonly continues: boolean;
}

/**
 * Tells whether a note group sounds within a bar, treating a zero-length group as present at its
 * start.
 */
const touches =
  (bar: Span): From<Group, boolean> =>
  (group) => {
    if (group.end === group.start) {
      return group.start >= bar.start && group.start < endOfSpan(bar);
    }
    return group.start < endOfSpan(bar) && group.end > bar.start;
  };

/** Clips a note group to the bounds of a bar. */
const segmentOf =
  (bar: Span): From<Group, Segment> =>
  (group) => ({
    group,
    start: Math.max(group.start, bar.start),
    end: Math.min(group.end, endOfSpan(bar)),
  });

/**
 * Writes the pitches of a group as one note name, or as a bracketed chord when there are several.
 */
const pitchesText: From<readonly number[], string> = (midis) => {
  if (midis.length === SINGLE) {
    return Arr.join(pipe(midis, Arr.map(pitchText)), "");
  }
  return `[${Arr.join(pipe(midis, Arr.map(pitchText)), " ")}]`;
};

/** Writes the head of a group, using drum voice names for kits and note names otherwise. */
const headOf =
  (voices: Option.Option<ReadonlyMap<number, string>>): From<Group, string> =>
  (group) =>
    Option.match(voices, {
      onNone: () => pitchesText(group.midis),
      onSome: (map) =>
        pipe(
          Arr.head(group.midis),
          Option.flatMap((midi) => Option.fromNullishOr(map.get(midi))),
          Option.getOrElse(() => ""),
        ),
    });

/**
 * Yields an attribute word only when its condition holds, so attributes can be spread
 * conditionally.
 */
const when = (condition: boolean, text: string): readonly string[] => {
  if (condition) {
    return [text];
  }
  return [];
};

/**
 * Lists the velocity, release, tie and lyric attributes of a segment, putting release only on the
 * final piece and lyrics only on the first.
 */
const attributesOf: From<Segment, readonly string[]> = ({ group, start, end }) => {
  const last = end === group.end;
  return [
    ...when(group.velocity !== FULL, `vel ${shareText(group.velocity)}`),
    ...when(last && group.release !== DEFAULT_RELEASE, `off ${shareText(group.release)}`),
    ...when(!last, "tie"),
    ...pipe(
      group.lyric,
      Option.filter(() => start === group.start),
      Option.map((text) => `lyric ${quoted(text)}`),
      Option.toArray,
    ),
  ];
};

/**
 * Lays a bar's segments out as cells, filling the gaps before, between and after them with rests.
 */
const cellsOf = (
  segments: readonly Segment[],
  bar: Span,
  head: From<Group, string>,
): readonly Cell[] => {
  const placed = Arr.reduce(
    segments,
    { cells: [] as readonly Cell[], cursor: bar.start },
    ({ cells, cursor }, segment) => ({
      cells: [
        ...cells,
        ...restsOf(segment.start - cursor),
        {
          head: head(segment.group),
          attributes: attributesOf(segment),
          length: segment.end - segment.start,
        },
      ],
      cursor: segment.end,
    }),
  );
  return [...placed.cells, ...restsOf(endOfSpan(bar) - placed.cursor)];
};

/** Writes one voice line of a part for a bar, or nothing when none of its groups sound there. */
const lineTextOf =
  (
    planned: PlannedPart,
    voices: Option.Option<ReadonlyMap<number, string>>,
    bar: Span,
  ): From<Line, Option.Option<VoiceText>> =>
  (line) => {
    const segments = pipe(line, Arr.filter(touches(bar)), Arr.map(segmentOf(bar)));
    return pipe(
      Arr.head(segments),
      Option.map((first) => ({
        text: `${planned.name}: ${cellsText(cellsOf(segments, bar, headOf(voices)))}`,
        continues: first.start > first.group.start,
      })),
    );
  };

/** Ordering that puts lines continuing tied notes before lines that start fresh in the bar. */
const continuedFirst = Order.mapInput(Order.Boolean, (voice: VoiceText) => !voice.continues);

/** The plan and bar a part's voice lines are written for. */
export interface VoiceContext {
  readonly plan: Plan;
  readonly bar: Span;
}

/** Writes the note lines of a part for one bar, using drum voice names for kit parts. */
export const voiceLinesOf: From<VoiceContext, From<PlannedPart, readonly string[]>> =
  ({ plan, bar }) =>
  (planned) => {
    const voices = pipe(
      Option.some(plan.drumVoices),
      Option.filter(() => planned.source.kind === "kit"),
    );
    const texts = pipe(planned.lines, Arr.map(lineTextOf(planned, voices, bar)), Arr.getSomes);
    return pipe(
      Arr.sort(texts, continuedFirst),
      Arr.map((voice) => voice.text),
    );
  };
