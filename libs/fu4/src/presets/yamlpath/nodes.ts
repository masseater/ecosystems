import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

/**
 * Tree-sitter node types of YAML mappings in block and flow style.
 * @hime5 fu4.nodes.mappings
 */
const MAPPINGS = new Set(["block_mapping", "flow_mapping"]);

/**
 * Tree-sitter node types of YAML sequences in block and flow style.
 * @hime5 fu4.nodes.sequences
 */
const SEQUENCES = new Set(["block_sequence", "flow_sequence"]);

/**
 * Tree-sitter node types of key-value entries in block and flow mappings.
 * @hime5 fu4.nodes.pairs
 */
const PAIRS = new Set(["block_mapping_pair", "flow_pair"]);

/**
 * Tree-sitter node types that wrap a YAML value with its anchors, tags and comments.
 * @hime5 fu4.nodes.containers
 */
const CONTAINERS = new Set(["block_node", "flow_node"]);

/**
 * Tree-sitter node types of single and double quoted YAML scalars.
 * @hime5 fu4.nodes.quoted
 */
const QUOTED = new Set(["single_quote_scalar", "double_quote_scalar"]);

/** Recognizes a YAML mapping in block or flow style. */
export const isMapping = (node: SyntaxNode): boolean => MAPPINGS.has(node.type);

/** Recognizes a YAML sequence in block or flow style. */
export const isSequence = (node: SyntaxNode): boolean => SEQUENCES.has(node.type);

/** Recognizes a key-value entry of a YAML mapping. */
export const isPair = (node: SyntaxNode): boolean => PAIRS.has(node.type);

/** Recognizes the node that wraps a YAML value with its anchors and comments. */
export const isContainer = (node: SyntaxNode): boolean => CONTAINERS.has(node.type);

/** Recognizes a YAML scalar in single or double quotes. */
export const isQuoted = (node: SyntaxNode): boolean => QUOTED.has(node.type);

/** Recognizes a YAML anchor that names a value for later aliases. */
export const isAnchor = (node: SyntaxNode): boolean => node.type === "anchor";

/** Recognizes a YAML alias that refers back to an anchored value. */
export const isAlias = (node: SyntaxNode): boolean => node.type === "alias";

/** Recognizes a YAML comment. */
export const isComment = (node: SyntaxNode): boolean => node.type === "comment";

/** Recognizes a child that carries the value itself, not an anchor or comment beside it. */
export const isContent = (node: SyntaxNode): boolean => !isAnchor(node) && !isComment(node);

/** Picks a node's child by position, if present. */
export const childAt =
  (index: number) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    Arr.get(node.children, index);

/** Picks the first named child of a node that meets a condition. */
export const namedWhere =
  (predicate: (node: SyntaxNode) => boolean) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    pipe(node.namedChildren, Arr.findFirst(predicate));

/** Reads a node's parent, absent at the root. */
export const parentOf = (node: SyntaxNode): Option.Option<SyntaxNode> =>
  Option.fromNullishOr(node.parent);
