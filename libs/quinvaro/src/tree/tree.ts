import { Array as Arr, Option, pipe } from "effect";

import type { Span } from "#/span/index.ts";

/** @hime5 quinvaro.tree.shape */
export interface TreeShape<Node> {
  readonly children: (node: Node) => readonly Node[];
  readonly span: (node: Node) => Span;
}

export const pathAt =
  <Node>({ children, span }: TreeShape<Node>) =>
  (root: Node, offset: number): readonly Node[] => {
    const holds = (node: Node): boolean => {
      const { start, end } = span(node);
      return start <= offset && offset < end;
    };
    const walk = (node: Node): readonly Node[] => [
      node,
      ...pipe(
        children(node),
        Arr.findFirst(holds),
        Option.match({ onNone: (): readonly Node[] => [], onSome: walk }),
      ),
    ];
    return walk(root);
  };
