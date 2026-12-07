import { Array as Arr, Option, Predicate, Result, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import type { Document } from "./document.ts";
import { isPair, namedWhere, parentOf } from "./nodes.ts";
import { resolveTarget, walk } from "./query.ts";
import type { Route } from "./query.ts";

/** Node a route reaches after following aliases, with the node that holds it in the tree. */
interface Resolved {
  readonly target: SyntaxNode;
  readonly structural: SyntaxNode;
}

/** Walks a route and resolves aliases, keeping both the target and its place in the tree. */
const resolveRoute =
  (document: Document) =>
  (route: Route): Result.Result<Resolved, string> =>
    Result.flatMap(walk(document)(route), (found) =>
      Result.map(resolveTarget(document)(found), (target) => {
        if (target.id === found.id) {
          return { target, structural: target };
        }
        return { target, structural: found };
      }),
    );

/** Tells whether a route's last step is a mapping key. */
const endsWithKey = (route: Route): boolean => Option.exists(Arr.last(route), Predicate.isString);

/** Gets a node's parent, or the node when it has none. */
const parentOrSelf = (node: SyntaxNode): SyntaxNode => Option.getOrElse(parentOf(node), () => node);

/** Gets exactly the value node a route names, or nothing when it is a key-value pair. */
export const queryExact =
  (document: Document) =>
  (route: Route): Result.Result<Option.Option<SyntaxNode>, string> =>
    Result.map(resolveRoute(document)(route), ({ target }) =>
      pipe(
        Option.some(target),
        Option.filter((node) => !isPair(node)),
      ),
    );

/** Gets the key-value pair around a node, stepping up when the node is not one. */
const pairOrParent = (structural: SyntaxNode): SyntaxNode => {
  if (isPair(structural)) {
    return structural;
  }
  return parentOrSelf(structural);
};

/** Widens a route's node to the whole key-value entry when the route ends with a key. */
const prettyNode = (route: Route, structural: SyntaxNode): SyntaxNode => {
  if (!endsWithKey(route)) {
    return structural;
  }
  const node = pairOrParent(structural);
  if (node.type === "block_mapping_pair") {
    return node;
  }
  return parentOrSelf(node);
};

/** Gets the node a route names, widened to its whole entry for readable findings. */
export const queryPretty =
  (document: Document) =>
  (route: Route): Result.Result<SyntaxNode, string> =>
    Result.map(resolveRoute(document)(route), ({ structural }) => prettyNode(route, structural));

/** Gets the entry that holds the key of a route's node, stepping past block scalars. */
const keyParent = (structural: SyntaxNode): SyntaxNode => {
  if (isPair(structural)) {
    return structural;
  }
  if (structural.type === "block_scalar") {
    return parentOrSelf(parentOrSelf(structural));
  }
  return parentOrSelf(structural);
};

/** Gets the key of a block or flow mapping entry. */
const keyNode = (parent: SyntaxNode): Result.Result<SyntaxNode, string> => {
  if (parent.type === "flow_mapping") {
    return Result.fromOption(
      namedWhere((node) => node.type === "flow_node")(parent),
      () => `${parent.type} has no flow_node`,
    );
  }
  return Result.fromOption(fieldOf("key")(parent), () => `${parent.type} has no key`);
};

/** Gets only the key of the entry a route names, failing on routes ending in an index. */
export const queryKeyOnly =
  (document: Document) =>
  (route: Route): Result.Result<SyntaxNode, string> => {
    if (!endsWithKey(route)) {
      return Result.fail("route must end with a key component for key-only routes");
    }
    return Result.flatMap(resolveRoute(document)(route), ({ structural }) =>
      keyNode(keyParent(structural)),
    );
  };
