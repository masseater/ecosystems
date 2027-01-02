import { parse } from "@plussub/srt-vtt-parser";
import { Array as Arr, Option, Predicate, Result, String as Str, pipe } from "effect";

import type { Parser, Span, Unit } from "#/document/parser.ts";

import { assParser } from "./ass.ts";
import { lineSpansOf, proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.subtitles.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 injection-bisect.subtitles.time-mark */
const TIME_MARK = "-->";

/** @hime5 injection-bisect.subtitles.vtt-header */
const VTT_HEADER = "WEBVTT";

/** @hime5 injection-bisect.subtitles.note-header */
const NOTE_HEADER = "NOTE";

/** @hime5 injection-bisect.subtitles.boundary-characters */
const BOUNDARY_CHARACTERS: ReadonlySet<string> = new Set([" ", "\t", "\r", "\n"]);

const normalizeLineBreaks = (text: string): string =>
  pipe(text, Str.replaceAll("\r\n", "\n"), Str.replaceAll("\r", "\n"));

const startsWithWord = (word: string, text: string): boolean => {
  if (!Str.startsWith(word)(text)) {
    return false;
  }
  const next = text[word.length];
  return Predicate.isUndefined(next) || BOUNDARY_CHARACTERS.has(next);
};

const hasVttHeader = (text: string): boolean => startsWithWord(VTT_HEADER, Str.trimStart(text));

const cuesOf = (text: string): readonly string[] =>
  Result.match(
    Result.try(() => parse(normalizeLineBreaks(text))),
    {
      onFailure: () => [],
      onSuccess: ({ entries }) =>
        pipe(
          entries,
          Arr.flatMap(({ text: cue }) => Str.split("\n")(cue)),
        ),
    },
  );

const noteFrom = (lines: readonly string[]): Option.Option<string> =>
  pipe(
    lines,
    Option.liftPredicate(Arr.isReadonlyArrayNonEmpty),
    Option.map((parts) => Str.trimEnd(Arr.join("\n")(parts))),
  );

const addNoteLine = (
  state: { readonly done: readonly string[]; readonly current: readonly string[] },
  line: string,
): { readonly done: readonly string[]; readonly current: readonly string[] } => {
  if (line === "") {
    return {
      done: [...state.done, ...Option.toArray(noteFrom(state.current))],
      current: [],
    };
  }
  if (Arr.isReadonlyArrayNonEmpty(state.current) || startsWithWord(NOTE_HEADER, line)) {
    return { done: state.done, current: [...state.current, line] };
  }
  return state;
};

const notesOf = (text: string): readonly string[] => {
  const final = Arr.reduce(
    Str.split("\n")(normalizeLineBreaks(text)),
    { done: [], current: [] },
    addNoteLine,
  );
  return [...final.done, ...Option.toArray(noteFrom(final.current))];
};

/** @hime5 injection-bisect.subtitles.cue-range-state */
interface CueRangeState {
  readonly waiting: boolean;
  readonly open: Option.Option<Span>;
}

const openedCue = (state: CueRangeState, span: Span): Option.Option<Span> =>
  Option.match(state.open, {
    onSome: (open) => Option.some({ start: open.start, end: span.end }),
    onNone: () => {
      if (!state.waiting) {
        return Option.none<Span>();
      }
      return Option.some({ start: span.start, end: span.end });
    },
  });

const nextCueRange = (
  state: CueRangeState,
  [line, span]: readonly [string, Span],
): readonly [CueRangeState, Option.Option<Span>] => {
  if (Str.trim(line) === "") {
    return [{ waiting: false, open: Option.none<Span>() }, state.open];
  }
  return [
    {
      waiting: state.waiting || Str.includes(TIME_MARK)(line),
      open: openedCue(state, span),
    },
    Option.none<Span>(),
  ];
};

const cueRangesOf = (lines: readonly (readonly [string, Span])[]): readonly Span[] => {
  const [final, outputs] = Arr.mapAccum(
    lines,
    { waiting: false, open: Option.none<Span>() },
    nextCueRange,
  );
  return [...Arr.getSomes(outputs), ...Option.toArray(final.open)];
};

const noteRangesOf = (lines: readonly (readonly [string, Span])[]): readonly Span[] => {
  const final = Arr.reduce(
    lines,
    { open: Option.none<Span>(), done: [] as readonly Span[] },
    (state, [line, span]) => {
      if (line === "") {
        return {
          open: Option.none<Span>(),
          done: [...state.done, ...Option.toArray(state.open)],
        };
      }
      if (Option.isSome(state.open)) {
        return {
          open: Option.some({ start: state.open.value.start, end: span.end }),
          done: state.done,
        };
      }
      if (startsWithWord(NOTE_HEADER, line)) {
        return { open: Option.some({ start: span.start, end: span.end }), done: state.done };
      }
      return state;
    },
  );
  return [...final.done, ...Option.toArray(final.open)];
};

const subtitleUnitsOf = (text: string): readonly Unit[] => {
  const lines = lineSpansOf(text);
  const ranges = [...noteRangesOf(lines), ...cueRangesOf(lines)];
  return proseUnitsOf({ text, lineEndings: true, ranges })([...notesOf(text), ...cuesOf(text)]);
};

const hasCues = (text: string): boolean => cuesOf(text).length > EMPTY_LENGTH;

/** @hime5 injection-bisect.subtitles.vtt-parser */
export const vttParser: Parser = {
  format: "vtt",
  extensions: [".vtt"],
  accepts: (text) => hasVttHeader(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.srt-parser */
export const srtParser: Parser = {
  format: "srt",
  extensions: [".srt"],
  accepts: (text) => !hasVttHeader(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.parsers */
export const SUBTITLE_PARSERS: readonly Parser[] = [vttParser, srtParser, assParser];
