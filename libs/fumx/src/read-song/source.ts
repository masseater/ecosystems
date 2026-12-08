import { Option, pipe } from "effect";
import type { AstNode } from "langium";

import type { From } from "#/from.ts";

/** @hime5 fumx.source.first Offset that turns zero-based parser positions into the one-based lines and columns shown to people. */
const FIRST = 1;

/** @hime5 fumx.source.unknown Line and column reported for a node that has no place in the source text. */
const UNKNOWN = 0;

export interface SourcePosition {
  readonly sourceLine: number;
  readonly sourceColumn: number;
}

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
