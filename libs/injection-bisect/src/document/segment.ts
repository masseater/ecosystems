import { Array as Arr, Match, Option, Order, String as Str, pipe } from "effect";

import type { Parser, Span } from "./parser.ts";
import { DEFAULT_PARSERS } from "./parsers.ts";

/**
 * Offset where a document or a match starts.
 * @hime5 injection-bisect.segment.first-offset
 */
const FIRST = 0;

/**
 * Format value asking to detect the format of a document from its content.
 * @hime5 injection-bisect.segment.auto-format
 */
export const AUTO = "auto";

/**
 * Matches one sentence of prose in English or Japanese, ending at a terminator or a paragraph or
 * list break.
 * @hime5 injection-bisect.segment.sentence
 */
const SENTENCE =
  /(?:[^\n。．！？.!?]|[.!?](?!\s|$)|(?<![>\n])\n(?![^\S\n]*(?:\n|[-*#<>|]|\d+[.)]|$)))+[。．！？.!?]*[^\S\n]*\n*/gu;

/** Location of a sentence in its text, or nothing when it is only whitespace. */
const spanOf = (sentence: string, index: number): readonly Span[] => {
  if (Str.trim(sentence) === "") {
    return [];
  }
  return [{ start: index, end: index + sentence.length }];
};

/** Splits prose into the locations of its sentences. */
const proseSentencesOf = (text: string): readonly Span[] =>
  pipe(
    [...Str.matchAll(SENTENCE)(text)],
    Arr.flatMap((match) => spanOf(match[FIRST], match.index ?? FIRST)),
  );

/**
 * Fallback reader treating the whole text as prose, used when no format is detected.
 * @hime5 injection-bisect.segment.plain-parser
 */
export const plainParser: Parser = {
  format: "plain",
  extensions: [".txt", ".text", ".log", ".tex", ".rst", ".adoc", ".org", ".textile"],
  accepts: () => true,
  unitsOf: (text) => [{ kind: "prose", start: FIRST, end: text.length }],
};

/** Tells whether a reader handles a format given by name or alias, ignoring case. */
export const isNamed =
  (name: string) =>
  ({ format, aliases = [] }: Parser): boolean => {
    const lowered = Str.toLowerCase(name);
    return format === lowered || aliases.includes(lowered);
  };

/** Orders sentence locations by where they begin. */
const byStart = Order.mapInput(Order.Number, ({ start }: Span) => start);

/**
 * Builds the function that splits a document into sentences using a set of format readers,
 * detecting the format when it is not given.
 */
export const segmenterOf = (
  parsers: readonly Parser[],
): ((document: Readonly<{ text: string; format?: string }>) => readonly Span[]) => {
  const detected = (text: string): Parser =>
    Option.getOrElse(
      Arr.findFirst(parsers, (parser) => parser.accepts(text)),
      () => plainParser,
    );
  const named = (format: string, text: string): Parser =>
    Option.getOrElse(Arr.findFirst([...parsers, plainParser], isNamed(format)), () =>
      detected(text),
    );
  const segmentsOf = (parser: Parser, text: string): readonly Span[] =>
    pipe(
      parser.unitsOf(text),
      Arr.flatMap((unit) => {
        const inner = Str.slice(unit.start, unit.end)(text);
        const spans = Match.value(unit).pipe(
          Match.when({ kind: "prose" }, () => proseSentencesOf(inner)),
          Match.when({ kind: "whole" }, () => spanOf(inner, FIRST)),
          Match.when({ kind: "nested" }, ({ format }) => segmentsOf(named(format, inner), inner)),
          Match.exhaustive,
        );
        return pipe(
          spans,
          Arr.map(({ start, end }) => ({ start: start + unit.start, end: end + unit.start })),
        );
      }),
    );
  const chosen = (format: string, text: string): Parser => {
    if (format === AUTO) {
      return detected(text);
    }
    return named(format, text);
  };
  return ({ text, format = AUTO }) => Arr.sort(segmentsOf(chosen(format, text), text), byStart);
};

/** Splits a document into sentences with every built-in format reader. */
export const sentencesOf = segmenterOf(DEFAULT_PARSERS);
