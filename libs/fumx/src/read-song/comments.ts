import { Array as Arr, Option, pipe } from "effect";
import { CstUtils, isLeafCstNode } from "langium";
import type { AstNode, CstNode, LeafCstNode } from "langium";

import type { From } from "./problem.ts";

/**
 * Token types of single-line and multi-line comments in the fumx grammar.
 * @hime5 fumx.comments.comment-token-kinds
 */
const KINDS = ["SL_COMMENT", "ML_COMMENT"];

/**
 * Offset that turns zero-based Langium positions into the one-based lines and columns people read.
 * @hime5 fumx.comments.first
 */
const FIRST = 1;

/** A comment written in a song, with its one-based position and its raw text. */
export interface SourceComment {
  readonly line: number;
  readonly column: number;
  readonly text: string;
}

/** Flattens a concrete syntax tree into its leaf tokens, hidden ones included. */
const leavesOf: From<CstNode, readonly LeafCstNode[]> = (cst) =>
  CstUtils.streamCst(cst)
    .filter((node) => isLeafCstNode(node))
    .toArray();

/** Tells whether a hidden token is a comment rather than whitespace. */
const isComment: From<LeafCstNode, boolean> = (leaf) =>
  leaf.hidden && Arr.contains(KINDS, leaf.tokenType.name);

/**
 * Lists every comment in a parsed song with its position, so tools can read directives or notes
 * written there.
 */
export const commentsOf: From<AstNode, readonly SourceComment[]> = (root) =>
  pipe(
    Option.fromNullishOr(root.$cstNode),
    Option.map(leavesOf),
    Option.getOrElse((): readonly LeafCstNode[] => []),
    Arr.filter(isComment),
    Arr.map((leaf) => ({
      line: leaf.range.start.line + FIRST,
      column: leaf.range.start.character + FIRST,
      text: leaf.text,
    })),
  );
