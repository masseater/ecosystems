import { Option, pipe } from "effect";
import type { AstNode } from "langium";

import type { From } from "#/from.ts";

/**
 * Offset that turns zero-based parser positions into the one-based lines and columns shown to
 * people.
 * @hime5 fumx.source.first
 */
const FIRST = 1;

/**
 * Line and column reported for a node that has no place in the source text.
 * @hime5 fumx.source.unknown
 */
const UNKNOWN = 0;

/** Line and column in the song text where an item was written, counted from one. */
export interface SourcePosition {
  readonly sourceLine: number;
  readonly sourceColumn: number;
}

/** Finds where a syntax node starts in the song text. */
export const sourceOf: From<AstNode, SourcePosition> = (node) =>
  pipe(
    Option.fromNullishOr(node.$cstNode),
    Option.match({
      onNone: () => ({ sourceLine: UNKNOWN, sourceColumn: UNKNOWN }),
      onSome: (cst) => ({
        sourceLine: cst.range.start.line + FIRST,
        sourceColumn: cst.range.start.character + FIRST,
      }),
    }),
  );
