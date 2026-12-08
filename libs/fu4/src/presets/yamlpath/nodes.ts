import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

/** @hime5 fu4.nodes.mappings Tree-sitter node types of YAML mappings in block and flow style. */
const MAPPINGS = new Set(["block_mapping", "flow_mapping"]);

/** @hime5 fu4.nodes.sequences Tree-sitter node types of YAML sequences in block and flow style. */
const SEQUENCES = new Set(["block_sequence", "flow_sequence"]);

/** @hime5 fu4.nodes.pairs Tree-sitter node types of key-value entries in block and flow mappings. */
const PAIRS = new Set(["block_mapping_pair", "flow_pair"]);

/** @hime5 fu4.nodes.containers Tree-sitter node types that wrap a YAML value with its anchors, tags and comments. */
const CONTAINERS = new Set(["block_node", "flow_node"]);

/** @hime5 fu4.nodes.quoted Tree-sitter node types of single and double quoted YAML scalars. */
const QUOTED = new Set(["single_quote_scalar", "double_quote_scalar"]);

export const isMapping = (node: SyntaxNode): boolean => MAPPINGS.has(node.type);

export const isSequence = (node: SyntaxNode): boolean => SEQUENCES.has(node.type);

export const isPair = (node: SyntaxNode): boolean => PAIRS.has(node.type);

export const isContainer = (node: SyntaxNode): boolean => CONTAINERS.has(node.type);

export const isQuoted = (node: SyntaxNode): boolean => QUOTED.has(node.type);

export const isAnchor = (node: SyntaxNode): boolean => node.type === "anchor";

export const isAlias = (node: SyntaxNode): boolean => node.type === "alias";

export const isComment = (node: SyntaxNode): boolean => node.type === "comment";

export const isContent = (node: SyntaxNode): boolean => !isAnchor(node) && !isComment(node);

export const childAt =
  (index: number) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    Arr.get(node.children, index);

export const namedWhere =
  (predicate: (node: SyntaxNode) => boolean) =>
  (node: SyntaxNode): Option.Option<SyntaxNode> =>
    pipe(node.namedChildren, Arr.findFirst(predicate));

export const parentOf = (node: SyntaxNode): Option.Option<SyntaxNode> =>
  Option.fromNullishOr(node.parent);
