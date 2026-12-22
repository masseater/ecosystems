import { Array as Arr, Match, Option, pipe } from "effect";

import { el, optional, raw } from "#/document/index.ts";
import type { Html } from "#/document/index.ts";

import { Callout, CodeBlock, TableBlock, Text } from "./blocks.ts";
import type { Context } from "./blocks.ts";
import { outlineOf } from "./headings.ts";
import type { TocEntry } from "./headings.ts";
import type { Block } from "./lines.ts";

type List = Extract<Block, { readonly type: "list" }>;
/** @hime5 calduren.site.content.nested */
type Nested = (blocks: readonly Block[]) => Html;

/** @hime5 calduren.site.content.first */
const FIRST = 1;

const listItem = (item: readonly Block[], ctx: Context, nested: Nested): Html =>
  Arr.match(item, {
    onEmpty: () => el("li", {}, nested(item)),
    onNonEmpty: ([first, ...rest]) => {
      const loose = pipe(
        rest,
        Arr.some((child) => child.type === "paragraph"),
      );
      if (first.type === "paragraph" && !loose) {
        return el("li", {}, Text(first.text, ctx), nested(rest));
      }
      return el("li", {}, nested(item));
    },
  });

const ListBlock = (block: List, ctx: Context, nested: Nested): Html => {
  const start = Option.liftPredicate(block.start, (value) => block.ordered && value !== FIRST);
  const items = pipe(
    block.items,
    Arr.map((item) => listItem(item, ctx, nested)),
  );
  if (block.ordered) {
    return el("ol", optional("start", start), items);
  }
  return el("ul", {}, items);
};

const blockOf = (block: Block, ctx: Context, nested: Nested): Html =>
  Match.value(block).pipe(
    Match.discriminatorsExhaustive("type")({
      heading: (heading) =>
        el(`h${heading.level}`, { id: ctx.idOf(heading) }, Text(heading.text, ctx)),
      paragraph: (paragraph) => el("p", {}, Text(paragraph.text, ctx)),
      code: (code) => CodeBlock(code.lang, code.text),
      list: (list) => ListBlock(list, ctx, nested),
      quote: (quote) => el("blockquote", {}, nested(quote.children)),
      callout: (callout) => Callout(callout.kind, nested(callout.children)),
      table: (table) => TableBlock(table, ctx),
      hr: () => raw("<hr>"),
    }),
  );

export const Blocks = (blocks: readonly Block[], ctx: Context): Html => {
  const nested: Nested = (children) => Blocks(children, ctx);
  return raw(
    pipe(
      blocks,
      Arr.map((block) => blockOf(block, ctx, nested).html),
      Arr.join("\n"),
    ),
  );
};

/** @hime5 calduren.site.content.rendered */
export interface Rendered {
  readonly html: Html;
  readonly toc: readonly TocEntry[];
}

export const renderBody = (
  blocks: readonly Block[],
  resolve: (href: string) => string,
): Rendered => {
  const outline = outlineOf(blocks);
  return { html: Blocks(blocks, { resolve, idOf: outline.idOf }), toc: outline.toc };
};
