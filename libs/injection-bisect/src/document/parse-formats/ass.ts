import { parse } from "ass-compiler";
import { Option, Result, Array as Arr, String as Str, pipe } from "effect";

import type { Parser, Span, Unit } from "#/document/parser.ts";

import { lineSpansOf, proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.ass.script-info */
const SCRIPT_INFO = /^\[Script Info\]/mu;

/** @hime5 injection-bisect.ass.start */
const START = 0;

/** @hime5 injection-bisect.ass.step */
const STEP = 1;

/** @hime5 injection-bisect.ass.title-key */
const TITLE_KEY = "title";

/** @hime5 injection-bisect.ass.dialogue-key */
const DIALOGUE_KEY = "dialogue";

/** @hime5 injection-bisect.ass.comment-key */
const COMMENT_KEY = "comment";

/** @hime5 injection-bisect.ass.colon */
const COLON = ":";

/** @hime5 injection-bisect.ass.comma */
const COMMA = ",";

const parsedOf = (text: string): Option.Option<ReturnType<typeof parse>> =>
  Result.match(
    Result.try(() => parse(text)),
    {
      onFailure: () => Option.none<ReturnType<typeof parse>>(),
      onSuccess: (parsed) => Option.some(parsed),
    },
  );

const textsOf = (parsed: ReturnType<typeof parse>): readonly string[] => [
  ...Option.toArray(Option.fromNullishOr(parsed.info.Title)),
  ...pipe(
    [...parsed.events.dialogue, ...parsed.events.comment],
    Arr.map(({ Text }) => Text.raw),
  ),
];

const keyAndColon = (line: string): Option.Option<readonly [string, number]> =>
  pipe(
    Str.indexOf(COLON)(line),
    Option.map(
      (colon) => [Str.toLowerCase(Str.trim(Str.slice(START, colon)(line))), colon] as const,
    ),
  );

const assRangesOf = (text: string, format: readonly string[]): readonly Span[] => {
  const fieldIndex = format.length - STEP;
  if (fieldIndex < START) {
    return [];
  }
  return pipe(
    lineSpansOf(text),
    Arr.flatMap(([line, span]) =>
      Option.match(keyAndColon(line), {
        onNone: () => [],
        onSome: ([key, colon]) => {
          if (key === TITLE_KEY) {
            return [{ start: span.start + colon + STEP, end: span.end }];
          }
          if (key !== DIALOGUE_KEY && key !== COMMENT_KEY) {
            return [];
          }
          const rest = Str.slice(colon + STEP)(line);
          const trimmed = Str.trimStart(rest);
          const valueStart = span.start + colon + STEP + (rest.length - trimmed.length);
          const fields = Str.split(COMMA)(trimmed);
          const [, starts] = Arr.mapAccum(
            fields,
            START,
            (from, field) => [from + field.length + COMMA.length, from] as const,
          );
          return pipe(
            Arr.get(starts, fieldIndex),
            Option.map((at) => ({ start: valueStart + at, end: span.end })),
            Option.toArray,
          );
        },
      }),
    ),
  );
};

const assUnitsOf = (text: string): readonly Unit[] =>
  pipe(
    parsedOf(text),
    Option.match({
      onNone: () => [],
      onSome: (parsed) =>
        proseUnitsOf({ text, ranges: assRangesOf(text, parsed.events.format) })(textsOf(parsed)),
    }),
  );

/** @hime5 injection-bisect.ass.parser */
export const assParser: Parser = {
  format: "ass",
  extensions: [".ass", ".ssa"],
  aliases: ["ssa"],
  accepts: (text) => SCRIPT_INFO.test(text),
  unitsOf: assUnitsOf,
};
