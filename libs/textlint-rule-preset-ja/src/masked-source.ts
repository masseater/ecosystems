import type { TxtParentNode } from "@textlint/ast-node-types";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Range } from "#/sentence-ranges.ts";

/** @hime5 textlint-rule-preset-ja.masked-source.no-offset */
const NO_OFFSET = 0;

/** @hime5 textlint-rule-preset-ja.masked-source.mask */
export interface Mask {
  readonly range: Range;
  readonly mark: string;
}

export type Inline = TxtParentNode["children"][number];

const childrenOf = (node: Inline): readonly Inline[] => {
  if ("children" in node) {
    return node.children;
  }
  return [];
};

const collect =
  <Found>(select: (node: Inline) => Option.Option<Found>) =>
  (node: Inline): readonly Found[] =>
    Option.match(select(node), {
      onNone: () => pipe(childrenOf(node), Arr.flatMap(collect(select))),
      onSome: (found) => [found],
    });

export const outermost = <Found>(
  parent: TxtParentNode,
  select: (node: Inline) => Option.Option<Found>,
): readonly Found[] => pipe(parent.children, Arr.flatMap(collect(select)));

export const maskedSource = (source: string, [base]: Range, masks: readonly Mask[]): string =>
  Arr.reduce(
    masks,
    source,
    (text, { range: [start, end], mark }) =>
      `${Str.slice(NO_OFFSET, start - base)(text)}${Str.repeat(end - start)(mark)}${Str.slice(end - base)(text)}`,
  );
