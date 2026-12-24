import { Array as Arr, pipe } from "effect";

import type { Block } from "./lines.ts";

export const nestedBlocks = (block: Block): readonly Block[] => {
  if (block.type === "list") {
    return pipe(
      block.items,
      Arr.flatMap(({ blocks }) => blocks),
    );
  }
  if (block.type === "quote" || block.type === "callout") {
    return block.children;
  }
  if (block.type === "footnotes") {
    return Arr.flatten(block.notes);
  }
  return [];
};
