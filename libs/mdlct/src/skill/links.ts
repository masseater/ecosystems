import { Array as Arr, Option, pipe } from "effect";
import type { Definition, Link, LinkReference, Root, RootContent } from "mdast";
import { visit } from "unist-util-visit";

import { spanOf } from "./markdown.ts";

/** @hime5 mdlct.links.autolink-bracket */
const AUTOLINK_BRACKET = 1;

/**
 * @hime5 mdlct.links.found-link
 * @internal
 */
export interface FoundLink {
  readonly node: Link | LinkReference;
  readonly url: string;
  readonly destination: number;
}

const destinationOf = (target: Link | Definition): number =>
  pipe(
    Option.fromUndefinedOr(target.data),
    Option.flatMap(({ destination }) => Option.fromUndefinedOr(destination)),
    Option.getOrElse(() => spanOf(target).start.offset + AUTOLINK_BRACKET),
  );

const definitionsIn = (tree: Root): ReadonlyMap<string, Definition> => {
  const definitions = new Map<string, Definition>();
  visit(tree, "definition", (node) => {
    definitions.getOrInsert(node.identifier, node);
  });
  return definitions;
};

const linkNodesIn = (children: readonly RootContent[]): readonly (Link | LinkReference)[] => {
  const found: (Link | LinkReference)[] = [];
  const under: Root = { type: "root", children: [...children] };
  visit(under, (node) => {
    if (node.type === "link" || node.type === "linkReference") {
      found.push(node);
    }
  });
  return found;
};

/** @internal */
export const linksOf = (
  tree: Root,
  children: readonly RootContent[] = tree.children,
): readonly FoundLink[] => {
  const definitions = definitionsIn(tree);
  const targetOf = (node: Link | LinkReference): Option.Option<Link | Definition> => {
    if (node.type === "link") {
      return Option.some(node);
    }
    return Option.fromUndefinedOr(definitions.get(node.identifier));
  };
  return pipe(
    linkNodesIn(children),
    Arr.flatMap((node) =>
      pipe(
        targetOf(node),
        Option.map((target) => ({ node, url: target.url, destination: destinationOf(target) })),
        Option.toArray,
      ),
    ),
  );
};
