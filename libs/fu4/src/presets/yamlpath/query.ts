import { Array as Arr, Option, Predicate, Result, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import { resolveAnchor } from "./document.ts";
import type { Document } from "./document.ts";
import {
  childAt,
  isAlias,
  isAnchor,
  isContainer,
  isContent,
  isMapping,
  isPair,
  isQuoted,
  isSequence,
  namedWhere,
} from "./nodes.ts";

/** One step into a YAML document: a mapping key or a sequence index. */
export type Component = number | string;

/** Steps leading from a document's top node down to the node a finding points at. */
export type Route = readonly Component[];

/**
 * Width of the quote mark removed from each end of a quoted key.
 * @hime5 fu4.yamlpath-query.quote-width
 */
const QUOTE_WIDTH = 1;

/**
 * Offset past the asterisk that starts an alias, where its anchor name begins.
 * @hime5 fu4.yamlpath-query.name-start
 */
const NAME_START = 1;

/**
 * Index of the child checked for an alias or anchor in front of a node.
 * @hime5 fu4.yamlpath-query.first
 */
const FIRST = 0;

/** Finds the node an alias refers to, failing on an anchor that is not defined before it. */
const resolved = (
  document: Document,
  alias: SyntaxNode,
  at: number,
): Result.Result<SyntaxNode, string> =>
  Result.fromOption(
    resolveAnchor(document)(Str.slice(NAME_START)(alias.text), at),
    () => `unknown alias: ${alias.text}`,
  );

/** Reads a mapping key as written, without its quotes. */
const keyText = (key: SyntaxNode): string =>
  Option.match(namedWhere(isContent)(key), {
    onNone: () => key.text,
    onSome: (scalar) => {
      if (isQuoted(scalar)) {
        return Str.slice(QUOTE_WIDTH, scalar.text.length - QUOTE_WIDTH)(scalar.text);
      }
      return scalar.text;
    },
  });

/** Gets the key node of a mapping entry, whether block pair or flow node. */
const keyOf = (child: SyntaxNode): Option.Option<SyntaxNode> => {
  if (isPair(child)) {
    return fieldOf("key")(child);
  }
  if (child.type === "flow_node") {
    return Option.some(child);
  }
  return Option.none();
};

/** Steps into the value under a key of a mapping, failing when the key is absent. */
const descendMapping = (node: SyntaxNode, expected: string): Result.Result<SyntaxNode, string> =>
  pipe(
    node.namedChildren,
    Arr.findFirst((child) => Option.exists(keyOf(child), (key) => keyText(key) === expected)),
    Option.map((child) => Option.getOrElse(fieldOf("value")(child), () => child)),
    Result.fromOption(() => `mapping has no key \`${expected}\``),
  );

/**
 * Syntax node kinds that stand for entries of a block or flow sequence.
 * @hime5 fu4.yamlpath-query.sequence-items
 */
const ITEMS = new Set(["block_sequence_item", "flow_node", "flow_pair"]);

/** Lists the entries of a sequence, unwrapping block items to their content. */
export const flattenSequence = (node: SyntaxNode): Result.Result<readonly SyntaxNode[], string> =>
  Result.all(
    pipe(
      node.namedChildren,
      Arr.filter((child) => ITEMS.has(child.type)),
      Arr.map((child) => {
        if (child.type !== "block_sequence_item") {
          return Result.succeed(child);
        }
        return Result.fromOption(
          namedWhere(isContainer)(child),
          () => "block_sequence_item is empty",
        );
      }),
    ),
  );

/** Steps into the entry at an index of a sequence, failing past its end. */
const descendSequence = (node: SyntaxNode, index: number): Result.Result<SyntaxNode, string> =>
  Result.flatMap(flattenSequence(node), (items) =>
    pipe(
      Arr.get(items, index),
      Option.map((child) => {
        if (child.type === "flow_pair") {
          return Option.getOrElse(fieldOf("value")(child), () => child);
        }
        return child;
      }),
      Result.fromOption(
        () => `index \`[${String(index)}]\` exceeds list size (${String(items.length)})`,
      ),
    ),
  );

/** Gets a node's content child, skipping anchors and comments and following aliases. */
const firstContent = (document: Document, node: SyntaxNode): Result.Result<SyntaxNode, string> => {
  const child = namedWhere(isContent)(node);
  if (Option.isNone(child)) {
    return Result.fail(`node of kind ${node.type} has no non-anchor, non-comment child`);
  }
  if (isAlias(child.value)) {
    return resolved(document, node, node.start);
  }
  return Result.succeed(child.value);
};

/** Takes one step down by key into a mapping or by index into a sequence. */
const step = (child: SyntaxNode, component: Component): Result.Result<SyntaxNode, string> => {
  if (isMapping(child) && Predicate.isString(component)) {
    return descendMapping(child, component);
  }
  if (isSequence(child) && Predicate.isNumber(component)) {
    return descendSequence(child, component);
  }
  return Result.fail(`unexpected node: \`${child.type}\``);
};

/** Moves from a node to its child named by one route step. */
export const descend =
  (document: Document) =>
  (node: SyntaxNode, component: Component): Result.Result<SyntaxNode, string> =>
    Result.flatMap(firstContent(document, node), (child) => step(child, component));

/** Follows a whole route from the document top to the node it names. */
export const walk =
  (document: Document) =>
  (route: Route): Result.Result<SyntaxNode, string> => {
    let focus: Result.Result<SyntaxNode, string> = Result.succeed(document.top);
    for (const component of route) {
      focus = pipe(
        focus,
        Result.flatMap((node) => descend(document)(node, component)),
      );
    }
    return focus;
  };

/** Replaces an aliased node with what the alias points at and an anchored one with its content. */
export const resolveTarget =
  (document: Document) =>
  (node: SyntaxNode): Result.Result<SyntaxNode, string> => {
    const first = childAt(FIRST)(node);
    if (Option.exists(first, isAlias)) {
      return resolved(document, Option.getOrThrow(first), Option.getOrThrow(first).start);
    }
    if (Option.exists(first, isAnchor)) {
      return namedWhere(isContent)(node).pipe(
        Option.getOrElse(() => node),
        Result.succeed,
      );
    }
    return Result.succeed(node);
  };
