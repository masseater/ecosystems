import { Array as Arr, Option, pipe } from "effect";
import type { Definition, FootnoteDefinition, FootnoteReference, Nodes, Root } from "mdast";

/** @hime5 calduren.site.marks.marks */
export interface Marks {
  readonly definitionOf: (identifier: string) => Option.Option<Definition>;
  readonly numberOf: (reference: FootnoteReference) => Option.Option<number>;
  readonly isFirst: (reference: FootnoteReference) => boolean;
  readonly footnotes: readonly FootnoteDefinition[];
}

/** @hime5 calduren.site.marks.first-number */
const FIRST_NUMBER = 1;

const childrenOf = (node: Nodes): readonly Nodes[] => {
  if ("children" in node) {
    return node.children;
  }
  return [];
};

const nodesIn = (node: Nodes): readonly Nodes[] => [
  node,
  ...pipe(childrenOf(node), Arr.flatMap(nodesIn)),
];

const firstOf = <Marked extends Readonly<{ identifier: string }>>(
  nodes: readonly Marked[],
): ReadonlyMap<string, Marked> =>
  new Map(
    pipe(
      Arr.reverse(nodes),
      Arr.map((node) => [node.identifier, node] as const),
    ),
  );

const isDefinition = (node: Nodes): node is Definition => node.type === "definition";

const isFootnote = (node: Nodes): node is FootnoteDefinition => node.type === "footnoteDefinition";

const isReference = (node: Nodes): node is FootnoteReference => node.type === "footnoteReference";

export const marksOf = (tree: Root): Marks => {
  const nodes = nodesIn(tree);
  const definitions = pipe(nodes, Arr.filter(isDefinition), firstOf);
  const footnotes = pipe(nodes, Arr.filter(isFootnote), firstOf);
  const references = pipe(nodes, Arr.filter(isReference));
  const firsts = firstOf(references);
  const order = Arr.dedupe(
    pipe(
      references,
      Arr.map(({ identifier }) => identifier),
    ),
  );
  return {
    definitionOf: (identifier) => Option.fromUndefinedOr(definitions.get(identifier)),
    numberOf: ({ identifier }) =>
      pipe(
        Arr.findFirstIndex(order, (name) => name === identifier),
        Option.map((index) => index + FIRST_NUMBER),
      ),
    isFirst: (reference) => firsts.get(reference.identifier) === reference,
    footnotes: pipe(
      order,
      Arr.flatMap((identifier) =>
        Option.toArray(Option.fromUndefinedOr(footnotes.get(identifier))),
      ),
    ),
  };
};
