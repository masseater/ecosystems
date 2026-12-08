import { parse } from "@plussub/srt-vtt-parser";
import { Result, String as Str, Array as Arr, pipe } from "effect";

import { assParser } from "./ass.ts";
import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/** @hime5 injection-bisect.subtitles.none Count of cues at which a text is not taken as a subtitle file. */
const NONE = 0;

/** @hime5 injection-bisect.subtitles.line-break Matches Windows and old Mac line endings so they can be normalized before parsing. */
const LINE_BREAK = /\r\n?/gu;

/** @hime5 injection-bisect.subtitles.vtt-header Matches the WEBVTT signature that tells WebVTT apart from SRT. */
const VTT_HEADER = /^\s*WEBVTT\b/u;

/** @hime5 injection-bisect.subtitles.note Matches a WebVTT NOTE block together with its following lines, since the cue parser drops these comments. */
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

/** @hime5 injection-bisect.subtitles.vtt-parser Recognizes WebVTT files by their header and splits them into note and cue units. */
export const vttParser: Parser = {
  format: "vtt",
  extensions: [".vtt"],
  accepts: (text) => VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.srt-parser Recognizes SubRip files, which have cues but no WebVTT header, and splits them into cue units. */
export const srtParser: Parser = {
  format: "srt",
  extensions: [".srt"],
  accepts: (text) => !VTT_HEADER.test(text) && hasCues(text),
  unitsOf: subtitleUnitsOf,
};

/** @hime5 injection-bisect.subtitles.parsers Readers of subtitle formats, registered together with the other document parsers. */
export const SUBTITLE_PARSERS: readonly Parser[] = [vttParser, srtParser, assParser];
