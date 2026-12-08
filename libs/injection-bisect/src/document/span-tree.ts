import { Array as Arr, Order, pipe } from "effect";

import type { Span } from "./parser.ts";

/** How to walk a parsed document: the text spans a node holds and its child nodes. */
export interface SpanTree<Node> {
  readonly own: (text: string, node: Node) => readonly Span[];
  readonly children: (node: Node) => readonly Node[];
}

/** Orders spans by where they begin. */
const byStart = Order.mapInput(Order.Number, ({ start }: Span) => start);

/** Sorts spans into the order they appear in the text. */
export const inSourceOrder = (spans: readonly Span[]): readonly Span[] => Arr.sort(spans, byStart);

/**
 * Builds a function that collects the spans of a node and all its descendants, shared by the HTML
 * and YAML parsers.
 */
export const spansOf = <Node>(
  tree: SpanTree<Node>,
): ((text: string, node: Node) => readonly Span[]) => {
  const spansIn = (text: string, node: Node): readonly Span[] => [
    ...tree.own(text, node),
    ...pipe(
      tree.children(node),
      Arr.flatMap((child) => spansIn(text, child)),
    ),
  ];
  return spansIn;
};
