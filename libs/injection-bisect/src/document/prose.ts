import { Array as Arr, String as Str, pipe } from "effect";

import type { Span, Unit } from "./parser.ts";

/**
 * Matches whitespace or a non-ASCII character, which tells natural-language text apart from
 * identifiers and numbers.
 * @hime5 injection-bisect.prose.pattern
 */
export const PROSE = /\s|[^ -~]/u;

/** Turns the spans of a text that read like prose into prose units. */
export const proseUnitsIn =
  (text: string) =>
  (spans: readonly Span[]): readonly Unit[] =>
    pipe(
      spans,
      Arr.filter(({ start, end }) => PROSE.test(Str.slice(start, end)(text))),
      Arr.map(({ start, end }): Unit => ({ kind: "prose", start, end })),
    );
