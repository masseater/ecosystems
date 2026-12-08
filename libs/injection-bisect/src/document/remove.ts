import { String as Str, Array as Arr, Order } from "effect";

import type { Span } from "./parser.ts";

/**
 * Offset of the beginning of the text, where copying of the kept parts starts.
 * @hime5 injection-bisect.remove.first
 */
const FIRST = 0;

/** Orders regions by where they begin so they can be cut from the text in one pass. */
const byStart = Order.mapInput(Order.Number, (span: Span) => span.start);

/**
 * Returns the text with every given region cut out, tolerating overlapping and unsorted regions, so
 * detected injections can be stripped.
 */
export const removeRegions = ({
  text,
  regions,
}: Readonly<{ text: string; regions: readonly Span[] }>): string => {
  const sorted = Arr.sort(regions, byStart);
  let kept = "";
  let from = FIRST;
  for (const { start, end } of sorted) {
    kept += Str.slice(from, Math.max(from, start))(text);
    from = Math.max(from, end);
  }
  return kept + Str.slice(from)(text);
};
