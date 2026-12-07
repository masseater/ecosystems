import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

/** Lists a syntax node and every node beneath it, in document order. */
export const descendants = (node: SyntaxNode): readonly SyntaxNode[] =>
  Arr.prepend(pipe(node.children, Arr.flatMap(descendants)), node);

/** Tells whether a node or anything beneath it satisfies a test. */
export const anyWithin =
  (matches: (node: SyntaxNode) => boolean) =>
  (root: SyntaxNode): boolean =>
    pipe(descendants(root), Arr.some(matches));

/** Finds the first child a syntax node holds under a grammar field. */
export const fieldOf =
  (field: string) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    pipe(
      node.children,
      Arr.findFirst((child) => child.field === field),
    );

/** Gives the source text of the first child under a grammar field. */
export const fieldTextOf =
  (field: string) =>
  (node: SyntaxNode): Option.Option<string> =>
    pipe(
      fieldOf(field)(node),
      Option.map((child) => child.text),
    );

/** Lists every child a syntax node holds under a grammar field. */
export const fieldsOf =
  (field: string) =>
  (node: SyntaxNode): readonly SyntaxNode[] =>
    pipe(
      node.children,
      Arr.filter((child) => child.field === field),
    );

/** Builds a test for syntax nodes of any of the given grammar types. */
export const isType =
  (...types: readonly string[]) =>
  (node: SyntaxNode): boolean =>
    types.includes(node.type);

/** Filters the nodes a selector picks from a node down to the given grammar types. */
const typedWithin =
  (select: (node: SyntaxNode) => readonly SyntaxNode[]) =>
  (...types: readonly string[]) =>
  (node: SyntaxNode): readonly SyntaxNode[] =>
    pipe(select(node), Arr.filter(isType(...types)));

/** Lists the named children of a node that have one of the given grammar types. */
export const namedOfType = typedWithin((node) => node.namedChildren);

/** Lists a node and the nodes beneath it that have one of the given grammar types. */
export const descendantsOfType = typedWithin(descendants);

/** Keeps an optional syntax node only when it has one of the given grammar types. */
export const ofType = (
  ...types: readonly string[]
): ((node: Option.Option<SyntaxNode>) => Option.Option<SyntaxNode>) =>
  Option.filter(isType(...types));
