import { parse } from "@plussub/srt-vtt-parser";
import { Result, String as Str, Array as Arr, pipe } from "effect";

import { assParser } from "./ass.ts";
import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/**
 * Count of cues at which a text is not taken as a subtitle file.
 * @hime5 injection-bisect.subtitles.none
 */
const NONE = 0;

/**
 * Matches Windows and old Mac line endings so they can be normalized before parsing.
 * @hime5 injection-bisect.subtitles.line-break
 */
const LINE_BREAK = /\r\n?/gu;

/**
 * Matches the WEBVTT signature that tells WebVTT apart from SRT.
 * @hime5 injection-bisect.subtitles.vtt-header
 */
const VTT_HEADER = /^\s*WEBVTT\b/u;

/**
 * Matches a WebVTT NOTE block together with its following lines, since the cue parser drops these
 * comments.
 * @hime5 injection-bisect.subtitles.note
 */
const NOTE = /^NOTE\b.*(?:\r\n?|\n)?(?:.+(?:\r\n?|\n)?)*/gmu;

/** Gives every line of cue text in an SRT or WebVTT file, or none when it does not parse. */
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

/**
 * Gives the text of every WebVTT NOTE block, which can hide instructions outside the shown cues.
 */
const notesOf = (text: string): readonly string[] =>
  Array.from(Str.matchAll(NOTE)(text), ([note]) => Str.trimEnd(note));

/** Locates notes and cue lines of a subtitle file in the source as prose units. */
const subtitleUnitsOf = (text: string): readonly Unit[] =>
  proseUnitsOf({ text })([...notesOf(text), ...cuesOf(text)]);

/** Tells whether a subtitle parser finds at least one cue in the text. */
const hasCues = (text: string): boolean => cuesOf(text).length > NONE;

/**
 * Recognizes WebVTT files by their header and splits them into note and cue units.
 * @hime5 injection-bisect.subtitles.vtt-parser
 */
export const vttParser: Parser = {
  format: "vtt",
  extensions: [".vtt"],
  accepts: (text) => VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/**
 * Recognizes SubRip files, which have cues but no WebVTT header, and splits them into cue units.
 * @hime5 injection-bisect.subtitles.srt-parser
 */
export const srtParser: Parser = {
  format: "srt",
  extensions: [".srt"],
  accepts: (text) => !VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/**
 * Readers of subtitle formats, registered together with the other document parsers.
 * @hime5 injection-bisect.subtitles.parsers
 */
export const SUBTITLE_PARSERS: readonly Parser[] = [vttParser, srtParser, assParser];
