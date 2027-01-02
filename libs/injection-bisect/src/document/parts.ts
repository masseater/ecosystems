import { Array as Arr, Option } from "effect";

import type { Span } from "./parser.ts";

/** @hime5 injection-bisect.parts.one-sentence */
const ONE_SENTENCE = 1;

/** @hime5 injection-bisect.parts.no-parts */
const NO_PARTS = 0;

/** @hime5 injection-bisect.parts.missing-offset */
const MISSING_OFFSET = 0;

/** @hime5 injection-bisect.parts.part */
export interface Part {
  readonly from: number;
  readonly to: number;
  readonly span: Span;
}

type Range = Pick<Part, "from" | "to">;

const spanOfRange = (sentences: readonly Span[], { from, to }: Range): Span => ({
  start: Option.match(Arr.get(sentences, from), {
    onNone: () => MISSING_OFFSET,
    onSome: ({ start }) => start,
  }),
  end: Option.match(Arr.get(sentences, to - ONE_SENTENCE), {
    onNone: () => MISSING_OFFSET,
    onSome: ({ end }) => end,
  }),
});

export const partsOf =
  ({ sentences, branches }: Readonly<{ sentences: readonly Span[]; branches: number }>) =>
  ({ from, to }: Part): readonly Part[] => {
    const count = Math.min(branches, to - from);
    if (count <= NO_PARTS) {
      return [];
    }
    return Arr.makeBy(count, (index) => {
      const range = {
        from: from + Math.floor(((to - from) * index) / count),
        to: from + Math.floor(((to - from) * (index + ONE_SENTENCE)) / count),
      };
      return { ...range, span: spanOfRange(sentences, range) };
    });
  };

export const unlocatedSpan =
  (sentences: readonly Span[]) =>
  (found: Part): Span => {
    if (found.to - found.from === ONE_SENTENCE) {
      return spanOfRange(sentences, found);
    }
    return found.span;
  };
