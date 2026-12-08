import { ancestorsBy } from "@r_masseater/lint-host/collections";
import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { anyWithin, fieldTextOf } from "#/presets/syntax/index.ts";

/** Parent of a syntax node, absent at the root. */
export const parentOf = (node: SyntaxNode): Option.Option<SyntaxNode> =>
  Option.fromNullishOr(node.parent);

/** First named child of a syntax node. */
export const firstNamed = (node: SyntaxNode): Option.Option<SyntaxNode> =>
  Arr.head(node.namedChildren);

/** Tells whether two syntax nodes are the same by id. */
export const sameNode =
  (node: SyntaxNode) =>
  (other: SyntaxNode): boolean =>
    other.id === node.id;

/**
 * Tells whether a missing node is the absent command name of a bare assignment, which the parser
 * marks but is valid shell.
 */
const isMissingName = (node: SyntaxNode): boolean =>
  node.isMissing &&
  Option.exists(
    parentOf(node),
    (parent) =>
      parent.type === "command_name" &&
      Option.exists(parentOf(parent), (command) =>
        pipe(
          command.namedChildren,
          Arr.some((child) => child.type === "variable_assignment"),
        ),
      ),
  );

/** Tells whether a tree holds a parse error, ignoring the missing name of a bare assignment. */
export const hasError = anyWithin(
  (node) => node.isError || (node.isMissing && !isMissingName(node)),
);

/** Enclosing syntax nodes from the parent up to the root. */
export const ancestors = ancestorsBy(parentOf);

/** Leading keyword of a node, such as local or export on a declaration. */
export const keywordOf = (node: SyntaxNode): string =>
  pipe(
    Arr.head(node.children),
    Option.map((child) => child.text),
    Option.getOrElse(() => ""),
  );

/** Variable an assignment node sets. */
export const assignmentNameOf = (node: SyntaxNode): Option.Option<string> =>
  Option.filter(fieldTextOf("name")(node), () => node.type === "variable_assignment");
