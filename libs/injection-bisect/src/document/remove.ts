import { String as Str, Array as Arr, Order } from "effect";

import type { Span } from "./parser.ts";

/** @hime5 injection-bisect.remove.first Offset of the beginning of the text, where copying of the kept parts starts. */
const FIRST = 0;

const byStart = Order.mapInput(Order.Number, (span: Span) => span.start);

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
