import { Array as Arr, Option } from "effect";

import type { Span } from "./parser.ts";

/**
 * Width of a part that holds a single sentence, where bisection stops.
 * @hime5 injection-bisect.parts.one-sentence
 */
const ONE_SENTENCE = 1;

/**
 * Offset used when a range has no sentence to take a location from.
 * @hime5 injection-bisect.parts.first-offset
 */
const FIRST = 0;

/** Range of sentences checked together during bisection, with the text location it covers. */
export interface Part {
  readonly from: number;
  readonly to: number;
  readonly span: Span;
}

/** Sentence indices that bound a part. */
type Range = Pick<Part, "from" | "to">;

/** Text location from the first to the last sentence of a range. */
const spanOfRange = (sentences: readonly Span[], { from, to }: Range): Span => ({
  start: Option.match(Arr.get(sentences, from), {
    onNone: () => FIRST,
    onSome: ({ start }) => start,
  }),
  end: Option.match(Arr.get(sentences, to - ONE_SENTENCE), {
    onNone: () => FIRST,
    onSome: ({ end }) => end,
  }),
});

/**
 * Splits a part into up to a given number of evenly sized subranges for the next round of
 * bisection.
 */
export const partsOf =
  ({ sentences, branches }: Readonly<{ sentences: readonly Span[]; branches: number }>) =>
  ({ from, to }: Part): readonly Part[] => {
    const count = Math.min(branches, to - from);
    return Arr.makeBy(count, (index) => {
      const range = {
        from: from + Math.floor(((to - from) * index) / count),
        to: from + Math.floor(((to - from) * (index + ONE_SENTENCE)) / count),
      };
      return { ...range, span: spanOfRange(sentences, range) };
    });
  };

/**
 * Location to report for a found part, its single sentence or the whole part when it could not be
 * narrowed further.
 */
export const unlocatedSpan =
  (sentences: readonly Span[]) =>
  (found: Part): Span => {
    if (found.to - found.from === ONE_SENTENCE) {
      return spanOfRange(sentences, found);
    }
    return found.span;
  };
