import { parse } from "@plussub/srt-vtt-parser";
import { Array as Arr, Option, Predicate, Result, String as Str, pipe } from "effect";

import type { Parser, Unit } from "#/document/parser.ts";

import { assParser } from "./ass.ts";
import { proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.subtitles.empty-length */
const EMPTY_LENGTH = 0;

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

const subtitleUnitsOf = (text: string): readonly Unit[] =>
  proseUnitsOf({ text, lineEndings: true })([...notesOf(text), ...cuesOf(text)]);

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
