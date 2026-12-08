import { Option, pipe } from "effect";
import type { AstNode } from "langium";

import type { From } from "#/from.ts";

/** @hime5 fumx.source.first */
const FIRST = 1;

/** @hime5 fumx.source.unknown */
const UNKNOWN = 0;

/** @hime5 fumx.source.source-position */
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
