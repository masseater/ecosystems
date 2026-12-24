import { Array as Arr, pipe } from "effect";

import type { Inline } from "./inline.ts";
import type { Block } from "./lines.ts";
import { nestedBlocks } from "./nested-blocks.ts";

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

const tableInlines = (block: Extract<Block, { readonly type: "table" }>): readonly Inline[] => [
  ...Arr.flatten(block.head),
  ...pipe(
    block.rows,
    Arr.flatMap((row) => Arr.flatten(Arr.take(row, block.head.length))),
  ),
];

const ownInlines = (block: Block): readonly Inline[] => {
  if (block.type === "heading" || block.type === "paragraph") {
    return block.content;
  }
  if (block.type === "table") {
    return tableInlines(block);
  }
  return [];
};

export const hrefsOf = (blocks: readonly Block[]): readonly string[] =>
  pipe(
    blocks,
    Arr.flatMap((block) =>
      Arr.appendAll(inlineHrefs(ownInlines(block)), hrefsOf(nestedBlocks(block))),
    ),
  );
