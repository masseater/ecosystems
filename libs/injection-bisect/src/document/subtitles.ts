import { parse } from "@plussub/srt-vtt-parser";
import { Result, String as Str, Array as Arr, pipe } from "effect";

import { assParser } from "./ass.ts";
import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/** @hime5 injection-bisect.subtitles.none */
const NONE = 0;

/** @hime5 injection-bisect.subtitles.line-break */
const LINE_BREAK = /\r\n?/gu;

/** @hime5 injection-bisect.subtitles.vtt-header */
const VTT_HEADER = /^\s*WEBVTT\b/u;

/** @hime5 injection-bisect.subtitles.note */
const NOTE = /^NOTE\b.*(?:\r\n?|\n)?(?:.+(?:\r\n?|\n)?)*/gmu;

const cuesOf = (text: string): readonly string[] =>
  Result.match(
    Result.try(() => parse(Str.replaceAll(LINE_BREAK, "\n")(text))),
    {
      onFailure: () => [],
      onSuccess: ({ entries }) =>
        pipe(
          entries,
          Arr.flatMap(({ text: cue }) => Str.split("\n")(cue)),
        ),
    },
  );

const notesOf = (text: string): readonly string[] =>
  Array.from(Str.matchAll(NOTE)(text), ([note]) => Str.trimEnd(note));

const subtitleUnitsOf = (text: string): readonly Unit[] =>
  proseUnitsOf({ text })([...notesOf(text), ...cuesOf(text)]);

const hasCues = (text: string): boolean => cuesOf(text).length > NONE;

/** @hime5 injection-bisect.subtitles.vtt-parser */
export const vttParser: Parser = {
  format: "vtt",
  extensions: [".vtt"],
  accepts: (text) => VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.srt-parser */
export const srtParser: Parser = {
  format: "srt",
  extensions: [".srt"],
  accepts: (text) => !VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.parsers */
export const SUBTITLE_PARSERS: readonly Parser[] = [vttParser, srtParser, assParser];
