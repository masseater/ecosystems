import { Array as Arr, Order, pipe } from "effect";

import type { Span } from "#/document/parser.ts";

interface SpanTree<Node> {
  readonly own: (text: string, node: Node) => readonly Span[];
  readonly children: (node: Node) => readonly Node[];
}

const byStart = Order.mapInput(Order.Number, ({ start }: Span) => start);

export const inSourceOrder = <Node extends Span>(spans: readonly Node[]): readonly Node[] =>
  Arr.sort(spans, byStart);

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
