import { CALENDAR_PARSERS } from "./calendar.ts";
import { codeParsersBesides } from "./code.ts";
import { csvParser, tsvParser } from "./csv.ts";
import { htmlParser } from "./html.ts";
import { jsonLinesParser, jsonParser } from "./json.ts";
import { markdownParser } from "./markdown.ts";
import type { Parser } from "./parser.ts";
import { SUBTITLE_PARSERS } from "./subtitles.ts";
import { xmlParser } from "./xml.ts";
import { yamlParser } from "./yaml.ts";

/**
 * Readers written for specific formats, whose names and extensions the generic source code readers
 * must not take over.
 * @hime5 injection-bisect.parsers.own
 */
const OWN_PARSERS: readonly Parser[] = [
  jsonParser,
  jsonLinesParser,
  ...SUBTITLE_PARSERS,
  ...CALENDAR_PARSERS,
  xmlParser,
  yamlParser,
  tsvParser,
  csvParser,
  markdownParser,
  htmlParser,
];

/**
 * Every built-in format reader, in the order formats are detected.
 * @hime5 injection-bisect.parsers.default
 */
export const DEFAULT_PARSERS: readonly Parser[] = [
  jsonParser,
  jsonLinesParser,
  ...SUBTITLE_PARSERS,
  ...CALENDAR_PARSERS,
  ...codeParsersBesides(OWN_PARSERS),
  xmlParser,
  yamlParser,
  tsvParser,
  csvParser,
  markdownParser,
  htmlParser,
];
