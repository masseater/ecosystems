import { JSON_EXTENSION } from "@r_masseater/glossary";
import { Array as Arr, String as Str, pipe } from "effect";
import { parseTree, visit } from "jsonc-parser";
import type { ParseError } from "jsonc-parser";

import type { Parser, Span, Unit } from "#/document/parser.ts";

import { proseUnitsIn } from "./prose.ts";

/** @hime5 injection-bisect.json.openings */
const OPENINGS: readonly string[] = ["{", "["];

/** @hime5 injection-bisect.json.quote */
const QUOTE = '"'.length;

/** @hime5 injection-bisect.json.start */
const START = 0;

/** @hime5 injection-bisect.json.comment-mark */
const COMMENT_MARK = "//".length;

/** @hime5 injection-bisect.json.block-end */
const BLOCK_END = "*/".length;

/** @hime5 injection-bisect.json.newline */
const NEWLINE = "\n";

const hasJsonOpening = (text: string): boolean => {
  const trimmed = Str.trimStart(text);
  return pipe(
    OPENINGS,
    Arr.some((opening) => Str.startsWith(opening)(trimmed)),
  );
};

const looksLikeJson = (text: string): boolean => {
  if (!hasJsonOpening(text)) {
    return false;
  }
  const errors: ParseError[] = [];
  parseTree(text, errors);
  return Arr.isArrayEmpty(errors);
};

const commentSpan = (text: string, start: number, end: number): Span => {
  if (Str.startsWith("//", start)(text)) {
    return { start: start + COMMENT_MARK, end };
  }
  return { start: start + COMMENT_MARK, end: end - BLOCK_END };
};

const jsonUnitsOf = (text: string): readonly Unit[] => {
  const spans: Span[] = [];
  visit(text, {
    onLiteralValue: (value: unknown, offset, length) => {
      if (typeof value === "string") {
        spans.push({ start: offset + QUOTE, end: offset + length - QUOTE });
      }
    },
    onComment: (offset, length) => {
      spans.push(commentSpan(text, offset, offset + length));
    },
  });
  return proseUnitsIn(text)(spans);
};

/** @hime5 injection-bisect.json.parser */
export const jsonParser: Parser = {
  format: "json",
  extensions: [JSON_EXTENSION, ".jsonc", ".jsonld", ".geojson", ".har", ".webmanifest"],
  accepts: looksLikeJson,
  unitsOf: jsonUnitsOf,
};

/** @hime5 injection-bisect.json.min-records */
const MIN_RECORDS = 2;

const recordsOf = (text: string): readonly Span[] => {
  const spans: Span[] = [];
  let start = START;
  for (const line of Str.split(NEWLINE)(text)) {
    const end = start + line.length;
    if (Str.trim(line) !== "") {
      spans.push({ start, end });
    }
    start = end + NEWLINE.length;
  }
  return spans;
};

const looksLikeJsonLines = (text: string): boolean => {
  const records = recordsOf(text);
  return (
    records.length >= MIN_RECORDS &&
    pipe(
      records,
      Arr.every(({ start, end }) => looksLikeJson(Str.slice(start, end)(text))),
    )
  );
};

/** @hime5 injection-bisect.json.lines-parser */
export const jsonLinesParser: Parser = {
  format: "jsonl",
  aliases: ["ndjson"],
  extensions: [".jsonl", ".ndjson"],
  accepts: looksLikeJsonLines,
  unitsOf: (text) =>
    pipe(
      recordsOf(text),
      Arr.map(({ start, end }): Unit => ({ kind: "nested", format: "json", start, end })),
    ),
};
