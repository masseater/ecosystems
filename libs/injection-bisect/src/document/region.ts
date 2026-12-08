import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import type { Span } from "./parser.ts";

/**
 * How many earlier regions one merge replaces, the last joined one.
 * @hime5 injection-bisect.region.merged-count
 */
const MERGED = 1;

/**
 * Stretch of a document judged to hold an injection, with the highest probability any of its parts
 * got.
 */
export interface Region extends Span {
  readonly probability: number;
}

/** Orders regions by where they begin in the text. */
const byStart = Order.mapInput(Order.Number, (region: Region) => region.start);

/** Merges flagged regions separated only by whitespace so one injected passage is reported once. */
export const joinRegions =
  (text: string) =>
  (regions: readonly Region[]): readonly Region[] => {
    const sorted = Arr.sort(regions, byStart);
    const joined: Region[] = [];
    for (const region of sorted) {
      const last = Arr.last(joined);
      if (
        Option.isSome(last) &&
        pipe(text, Str.slice(last.value.end, region.start), Str.trim) === ""
      ) {
        joined.splice(-MERGED, MERGED, {
          start: last.value.start,
          end: region.end,
          probability: Math.max(last.value.probability, region.probability),
        });
      } else {
        joined.push(region);
      }
    }
    return joined;
  };
