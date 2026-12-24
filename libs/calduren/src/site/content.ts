import { Array as Arr, Match, Option, pipe } from "effect";

import { EMPTY, el, optional, raw } from "#/document/index.ts";
import type { Html } from "#/document/index.ts";

import { Callout, CodeBlock, InlineContent, TableBlock } from "./blocks.ts";
import type { Context } from "./blocks.ts";
import type { Block, Item } from "./lines.ts";

type List = Extract<Block, { readonly type: "list" }>;
type Heading = Extract<Block, { readonly type: "heading" }>;
/** @hime5 calduren.site.content.nested */
type Nested = (blocks: readonly Block[]) => Html;

/** @hime5 calduren.site.content.first */
const FIRST = 1;

const checkboxOf = ({ checked }: Item): Html =>
  Option.match(checked, {
    onNone: () => EMPTY,
    onSome: (done) => el("input", { type: "checkbox", disabled: true, checked: done }),
  });

const listItem = (item: Item, ctx: Context, nested: Nested): Html =>
  Arr.match(item.blocks, {
    onEmpty: () => el("li", {}, checkboxOf(item)),
    onNonEmpty: ([first, ...rest]) => {
      const loose = pipe(
        rest,
        Arr.some((child) => child.type === "paragraph"),
      );
      if (first.type === "paragraph" && !loose) {
        return el("li", {}, checkboxOf(item), InlineContent(first.content, ctx), nested(rest));
      }
      return el("li", {}, checkboxOf(item), nested(item.blocks));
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

const footnote = (note: readonly Block[], index: number, nested: Nested): Html => {
  const number = index + FIRST;
  const back = el("a", { href: `#fnref:${number}`, "aria-label": "本文へ戻る" }, "↩");
  return el("li", { id: `fn:${number}` }, nested(note), back);
};

const Footnotes = (notes: readonly (readonly Block[])[], nested: Nested): Html => {
  const items = pipe(
    notes,
    Arr.map((note, index) => footnote(note, index, nested)),
  );
  return el("section", { class: "footnotes", "aria-label": "脚注" }, el("ol", {}, items));
};

const HeadingBlock = (heading: Heading, ctx: Context): Html => {
  const id = optional("id", ctx.idOf(heading));
  return el(`h${heading.level}`, id, InlineContent(heading.content, ctx));
};

const blockOf = (block: Block, ctx: Context, nested: Nested): Html =>
  Match.value(block).pipe(
    Match.discriminatorsExhaustive("type")({
      heading: (heading) => HeadingBlock(heading, ctx),
      paragraph: (paragraph) => el("p", {}, InlineContent(paragraph.content, ctx)),
      code: (code) => CodeBlock(code.lang, code.text),
      list: (list) => ListBlock(list, ctx, nested),
      quote: (quote) => el("blockquote", {}, nested(quote.children)),
      callout: (callout) => Callout(callout.kind, nested(callout.children)),
      table: (table) => TableBlock(table, ctx),
      footnotes: (footnotes) => Footnotes(footnotes.notes, nested),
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
