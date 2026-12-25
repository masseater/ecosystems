import { Array as Arr, Option, String as Str, pipe } from "effect";
import type { Code, InlineCode, Root, Yaml } from "mdast";
import { CONTINUE, SKIP, visit } from "unist-util-visit";

import { spanOf } from "./markdown.ts";

/** @hime5 mdlct.literal-places.line-break */
const LINE_BREAK = /\r?\n/u;

/** @hime5 mdlct.literal-places.start */
const START = 0;

/** @hime5 mdlct.literal-places.one */
const ONE = 1;

/**
 * @hime5 mdlct.literal-places.literal
 * @internal
 */
export type Literal = Code | InlineCode | Yaml;

/**
 * @hime5 mdlct.literal-places.place
 * @internal
 */
export interface Place {
  readonly line: number;
  readonly column: number;
}

/**
 * @hime5 mdlct.literal-places.placed-source
 * @internal
 */
export interface PlacedSource {
  readonly source: string;
  readonly placeOf: (index: number) => Place;
}

/** @internal */
export const codeIn = (tree: Root): readonly Literal[] => {
  const found: Literal[] = [];
  visit(tree, (node) => {
    if (node.type === "link" || node.type === "linkReference") {
      return SKIP;
    }
    if (node.type === "code" || node.type === "inlineCode") {
      found.push(node);
    }
    return CONTINUE;
  });
  return found;
};

const linesOf = (text: string): Arr.NonEmptyReadonlyArray<string> => Str.split(text, LINE_BREAK);

const lengthAfter = (last: string, text: string): number =>
  pipe(
    Str.lastIndexOf(last)(text),
    Option.map((at) => text.length - at - last.length),
    Option.getOrElse(() => START),
  );

/** @internal */
export const placedSourcesOf = (text: string): ((node: Literal) => PlacedSource) => {
  const textLines = linesOf(text);
  return (node) => {
    const { start, end } = spanOf(node);
    const lines = linesOf(node.value);
    const source = Arr.join(lines, "\n");
    const openingFence = Math.min(ONE, end.line - start.line + ONE - lines.length);
    const endOf = (line: number): number => {
      if (node.type === "inlineCode" && line === end.line) {
        const written = Str.slice(start.offset, end.offset)(text);
        return end.column - lengthAfter(Arr.lastNonEmpty(lines), written);
      }
      return (textLines[line - ONE] ?? "").length + ONE;
    };
    return {
      source,
      placeOf: (index): Place => {
        const above = linesOf(Str.slice(START, index)(source)).length - ONE;
        const rest = Arr.headNonEmpty(linesOf(Str.slice(index)(source)));
        const line = start.line + openingFence + above;
        return { line, column: endOf(line) - rest.length };
      },
    };
  };
};
