import { Array as Arr, Match, Option, Order, String as Str, pipe } from "effect";

import { AUTO } from "./auto.ts";
import { NO_DECODED } from "./decoded.ts";
import { DEFAULT_PARSERS } from "./parse-formats/index.ts";
import type { DecodedText, Parser, Span, Unit } from "./parser.ts";

/** @hime5 injection-bisect.segment.whole-match */
const WHOLE_MATCH = 0;

/** @hime5 injection-bisect.segment.start */
const START = 0;

/** @hime5 injection-bisect.segment.sentence */
const SENTENCE =
  /(?:[^\n。．！？.!?]|[.!?](?!\s|$)|(?<![>\n])\n(?![^\S\n]*(?:\n|[-*#<>|]|\d+[.)]|$)))+[。．！？.!?]*[^\S\n]*\n*/gu;

const spanOf = (sentence: string, index: number): readonly Span[] => {
  if (Str.trim(sentence) === "") {
    return [];
  }
  return [{ start: index, end: index + sentence.length }];
};

const proseSentencesOf = (text: string): readonly Span[] =>
  pipe(
    [...Str.matchAll(SENTENCE)(text)],
    Arr.flatMap((match) => spanOf(match[WHOLE_MATCH], match.index ?? START)),
  );

/** @hime5 injection-bisect.segment.plain-parser */
export const plainParser: Parser = {
  format: "plain",
  extensions: [".txt", ".text", ".log", ".tex", ".rst", ".adoc", ".org", ".textile"],
  accepts: () => true,
  unitsOf: (text) => [{ kind: "prose", start: START, end: text.length }],
};

export const isNamed =
  (name: string) =>
  ({ format, aliases = [] }: Parser): boolean => {
    const lowered = Str.toLowerCase(name);
    return format === lowered || aliases.includes(lowered);
  };

const byStart = Order.mapInput(Order.Number, ({ start }: Span) => start);

const byDecodedStart = Order.mapInput(Order.Number, ({ start }: DecodedText) => start);

/** @hime5 injection-bisect.segment.segmented */
interface Segmented {
  readonly spans: readonly Span[];
  readonly decoded: readonly DecodedText[];
  readonly wholeSpans: readonly Span[];
}

const shiftSpan =
  (offset: number) =>
  ({ start, end }: Span): Span => ({
    start: start + offset,
    end: end + offset,
  });

const shiftDecoded =
  (offset: number) =>
  ({ start, end, text }: DecodedText): DecodedText => ({
    start: start + offset,
    end: end + offset,
    text,
  });

const detectedParser = (parsers: readonly Parser[], text: string): Parser =>
  Option.getOrElse(
    Arr.findFirst(parsers, (parser) => parser.accepts(text)),
    () => plainParser,
  );

const namedParser = (parsers: readonly Parser[], format: string, text: string): Parser =>
  Option.getOrElse(Arr.findFirst([...parsers, plainParser], isNamed(format)), () =>
    detectedParser(parsers, text),
  );

const chosenParser = (parsers: readonly Parser[], format: string, text: string): Parser =>
  Match.value(format).pipe(
    Match.when(AUTO, () => detectedParser(parsers, text)),
    Match.orElse(() => namedParser(parsers, format, text)),
  );

const combineSegments = (pieces: readonly Segmented[]): Segmented => ({
  spans: pipe(
    pieces,
    Arr.flatMap(({ spans }) => spans),
  ),
  decoded: Arr.sort(
    pipe(
      pieces,
      Arr.flatMap(({ decoded }) => decoded),
    ),
    byDecodedStart,
  ),
  wholeSpans: pipe(
    pieces,
    Arr.flatMap(({ wholeSpans }) => wholeSpans),
  ),
});

const parserSegmentsIn = (parsers: readonly Parser[], parser: Parser, text: string): Segmented => {
  const unitSegmentsIn = (unit: Unit): Segmented => {
    const inner = Str.slice(unit.start, unit.end)(text);
    return Match.value(unit).pipe(
      Match.when({ kind: "prose" }, (prose) => ({
        spans: pipe(proseSentencesOf(inner), Arr.map(shiftSpan(prose.start))),
        decoded: prose.decoded ?? NO_DECODED,
        wholeSpans: [],
      })),
      Match.when({ kind: "whole" }, (whole) => {
        const spans = pipe(spanOf(inner, START), Arr.map(shiftSpan(whole.start)));
        return {
          spans,
          decoded: whole.decoded ?? NO_DECODED,
          wholeSpans: spans,
        };
      }),
      Match.when({ kind: "nested" }, ({ format, start }) => {
        const child = parserSegmentsIn(parsers, namedParser(parsers, format, inner), inner);
        return {
          spans: pipe(child.spans, Arr.map(shiftSpan(start))),
          decoded: pipe(child.decoded, Arr.map(shiftDecoded(start))),
          wholeSpans: pipe(child.wholeSpans, Arr.map(shiftSpan(start))),
        };
      }),
      Match.exhaustive,
    );
  };
  return combineSegments(pipe(parser.unitsOf(text), Arr.map(unitSegmentsIn)));
};

export const segmenterWithDecodedOf =
  (
    parsers: readonly Parser[],
  ): ((document: Readonly<{ text: string; format?: string }>) => Segmented) =>
  (document) => {
    const { text, format = AUTO } = document;
    const result = parserSegmentsIn(parsers, chosenParser(parsers, format, text), text);
    return {
      spans: Arr.sort(result.spans, byStart),
      decoded: result.decoded,
      wholeSpans: result.wholeSpans,
    };
  };

export const segmenterOf = (
  parsers: readonly Parser[],
): ((document: Readonly<{ text: string; format?: string }>) => readonly Span[]) => {
  const segmenter = segmenterWithDecodedOf(parsers);
  return (document) => segmenter(document).spans;
};

export const sentencesOf = segmenterOf(DEFAULT_PARSERS);
