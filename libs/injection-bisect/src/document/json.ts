import { Array as Arr, String as Str, pipe } from "effect";
import { parseTree, visit } from "jsonc-parser";
import type { ParseError } from "jsonc-parser";

import type { Parser, Span, Unit } from "./parser.ts";
import { proseUnitsIn } from "./prose.ts";

/** @hime5 injection-bisect.json.opening Leading bracket or brace that a text must start with before it is parsed as JSON, so plain prose is rejected cheaply. */
const OPENING = /^\s*[[{]/u;

/** @hime5 injection-bisect.json.quote Width of the double quote around a JSON string literal, trimmed so a span covers only the string's content. */
const QUOTE = '"'.length;

/** @hime5 injection-bisect.json.first Index of the whole match in a regular expression result and the fallback offset of a JSON Lines record. */
const FIRST = 0;

/** @hime5 injection-bisect.json.comment-mark Width of the opening marker of a JSON comment, skipped so a comment span covers only its text. */
const COMMENT_MARK = "//".length;

/** @hime5 injection-bisect.json.block-end Width of the closing marker of a block comment, cut from the end of its span. */
const BLOCK_END = "*/".length;

const looksLikeJson = (text: string): boolean => {
  if (!OPENING.test(text)) {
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

/** @hime5 injection-bisect.json.parser Recognizes JSON and its JSONC-based variants and splits them into string and comment units. */
export const jsonParser: Parser = {
  format: "json",
  extensions: [".json", ".jsonc", ".jsonld", ".geojson", ".har", ".webmanifest"],
  accepts: looksLikeJson,
  unitsOf: jsonUnitsOf,
};

/** @hime5 injection-bisect.json.line Matches each non-empty line, which is one record in JSON Lines. */
const LINE = /[^\n]+/gu;

/** @hime5 injection-bisect.json.min-records Fewest records a text needs before it is taken as JSON Lines rather than a single JSON value. */
const MIN_RECORDS = 2;

const recordsOf = (text: string): readonly Span[] =>
  pipe(
    Array.from(Str.matchAll(LINE)(text), (match) => {
      const start = match.index ?? FIRST;
      return { start, end: start + match[FIRST].length };
    }),
    Arr.filter(({ start, end }) => pipe(text, Str.slice(start, end), Str.trim) !== ""),
  );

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

/** @hime5 injection-bisect.json.lines-parser Recognizes JSON Lines and NDJSON and hands each record back to the JSON parser as a nested unit. */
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
