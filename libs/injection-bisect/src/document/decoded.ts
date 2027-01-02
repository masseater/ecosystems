import { Array as Arr, Order, Option, String as Str, pipe } from "effect";

import type { DecodedText, Span } from "./parser.ts";

/** @hime5 injection-bisect.decoded.no-decoded */
export const NO_DECODED: readonly DecodedText[] = [];

/** @hime5 injection-bisect.decoded.start */
const START = 0;

/** @hime5 injection-bisect.decoded.binary-search-step */
const BINARY_SEARCH_STEP = 1;

/** @hime5 injection-bisect.decoded.binary-search-midpoint */
const BINARY_SEARCH_MIDPOINT = 0.5;

const byStart = Order.mapInput(Order.Number, ({ start }: DecodedText) => start);

const firstMatching = (
  pieces: readonly DecodedText[],
  matches: (piece: DecodedText) => boolean,
): number => {
  const search = (low: number, high: number): number => {
    if (low >= high) {
      return low;
    }
    const middle = Math.floor(low + (high - low) * BINARY_SEARCH_MIDPOINT);
    return Option.match(Arr.get(pieces, middle), {
      onNone: () => low,
      onSome: (piece) => {
        if (matches(piece)) {
          return search(low, middle);
        }
        return search(middle + BINARY_SEARCH_STEP, high);
      },
    });
  };
  return search(START, pieces.length);
};

export const decodedTextIn = (text: string, decoded: readonly DecodedText[]) => {
  const ordered = Arr.sort(decoded, byStart);
  return ({ start, end }: Span): string => {
    const fromIndex = firstMatching(ordered, (piece) => piece.start >= start);
    const toIndex = firstMatching(ordered, (piece) => piece.start > end);
    const inside = pipe(
      ordered.slice(fromIndex, toIndex),
      Arr.filter((piece) => piece.end <= end),
    );
    if (Arr.isReadonlyArrayEmpty(inside)) {
      return Str.slice(start, end)(text);
    }
    const [from, pieces] = Arr.mapAccum(
      inside,
      start,
      (at, piece) => [piece.end, `${Str.slice(at, piece.start)(text)}${piece.text}`] as const,
    );
    return `${Arr.join("")(pieces)}${Str.slice(from, end)(text)}`;
  };
};
