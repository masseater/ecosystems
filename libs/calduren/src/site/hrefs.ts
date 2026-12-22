import { Array as Arr, pipe } from "effect";

import { parseInline } from "./inline.ts";
import type { Inline } from "./inline.ts";
import type { Block } from "./lines.ts";

const inlineHrefs = (nodes: readonly Inline[]): readonly string[] =>
  pipe(
    nodes,
    Arr.flatMap((node): readonly string[] => {
      if (node.type === "link") {
        return [node.href, ...inlineHrefs(node.children)];
      }
      if (node.type === "image") {
        return [node.src];
      }
      if (node.type === "strong" || node.type === "em" || node.type === "del") {
        return inlineHrefs(node.children);
      }
      return [];
    }),
  );

const textHrefs = (text: string): readonly string[] => inlineHrefs(parseInline(text));

const tableTexts = (block: Extract<Block, { readonly type: "table" }>): readonly string[] => [
  ...block.head,
  ...pipe(
    block.rows,
    Arr.flatMap((row) => Arr.take(row, block.head.length)),
  ),
];

export const hrefsOf = (blocks: readonly Block[]): readonly string[] =>
  pipe(
    blocks,
    Arr.flatMap((block): readonly string[] => {
      if (block.type === "heading" || block.type === "paragraph") {
        return textHrefs(block.text);
      }
      if (block.type === "list") {
        return hrefsOf(Arr.flatten(block.items));
      }
      if (block.type === "quote" || block.type === "callout") {
        return hrefsOf(block.children);
      }
      if (block.type === "table") {
        return pipe(tableTexts(block), Arr.flatMap(textHrefs));
      }
      return [];
    }),
  );
