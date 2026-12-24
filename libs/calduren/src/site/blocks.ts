import { Array as Arr, Match, Option, pipe } from "effect";

import { EMPTY, el, escape, optional, raw } from "#/document/index.ts";
import type { Child, Html } from "#/document/index.ts";

import { highlight } from "./highlight.ts";
import type { Inline } from "./inline.ts";
import type { Align, Block, CalloutKind } from "./lines.ts";

/** @hime5 calduren.site.blocks.context */
export interface Context {
  readonly resolve: (href: string) => string;
  readonly idOf: (heading: Block) => Option.Option<string>;
}

export type Table = Extract<Block, { readonly type: "table" }>;

const CALLOUT_LABEL: Readonly<Record<CalloutKind, string>> = {
  note: "メモ",
  tip: "ヒント",
  important: "重要",
  warning: "注意",
  caution: "警告",
};

const inlineNode = (node: Inline, ctx: Context, nested: (nodes: readonly Inline[]) => Html): Html =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("type")({
      text: (text) => raw(escape(text.text)),
      code: (code) => el("code", {}, code.text),
      strong: (strong) => el("strong", {}, nested(strong.children)),
      em: (em) => el("em", {}, nested(em.children)),
      del: (del) => el("del", {}, nested(del.children)),
      link: (link) => el("a", { href: ctx.resolve(link.href) }, nested(link.children)),
      image: (image) => el("img", { src: ctx.resolve(image.src), alt: image.alt, loading: "lazy" }),
      footnote: ({ number, first }) =>
        el(
          "sup",
          {},
          el("a", { href: `#fn:${number}`, id: first && `fnref:${number}` }, String(number)),
        ),
      break: () => raw("<br>"),
    }),
  );

export const joined = (parts: readonly Html[]): Html =>
  raw(
    pipe(
      parts,
      Arr.map((part) => part.html),
      Arr.join(""),
    ),
  );

export const InlineContent = (nodes: readonly Inline[], ctx: Context): Html => {
  const nested = (children: readonly Inline[]): Html => InlineContent(children, ctx);
  return joined(
    pipe(
      nodes,
      Arr.map((node) => inlineNode(node, ctx, nested)),
    ),
  );
};

export const Callout = (kind: CalloutKind, children: Child): Html =>
  el(
    "aside",
    { class: `callout callout-${kind}`, role: "note" },
    el("p", { class: "callout-label" }, CALLOUT_LABEL[kind]),
    children,
  );

const languageOf = (lang: string): Option.Option<string> =>
  Option.liftPredicate(lang, (value) => value !== "");

export const CodeBlock = (lang: string, code: string): Html => {
  if (lang === "mermaid") {
    return el("div", { class: "figure" }, el("pre", { class: "mermaid" }, code));
  }
  const language = languageOf(lang);
  const label = Option.match(language, {
    onNone: () => EMPTY,
    onSome: (name) => el("span", { class: "code-lang" }, name),
  });
  const codeClass = pipe(
    language,
    Option.map((name) => `language-${name}`),
  );
  const body = el(
    "code",
    optional("class", codeClass),
    Option.getOrElse<Child, Child>(highlight(lang, code), () => code),
  );
  return el("div", { class: "code" }, label, el("pre", {}, body));
};

const styleOf = (align: readonly Align[], index: number): Option.Option<string> =>
  pipe(
    Arr.get(align, index),
    Option.filter((value) => value !== "none"),
    Option.map((value) => `text-align:${value}`),
  );

/** @hime5 calduren.site.blocks.cell */
type Cell = readonly Inline[];

const cellAt = (row: readonly Cell[], index: number): Cell =>
  Option.getOrElse(Arr.get(row, index), () => []);

export const TableBlock = (block: Table, ctx: Context): Html => {
  const cell = (tag: string, content: Cell, index: number): Html =>
    el(tag, optional("style", styleOf(block.align, index)), InlineContent(content, ctx));
  const head = el(
    "tr",
    {},
    pipe(
      block.head,
      Arr.map((content, index) => cell("th", content, index)),
    ),
  );
  const rowOf = (row: readonly Cell[]): Html =>
    el(
      "tr",
      {},
      pipe(
        block.head,
        Arr.map((_name, index) => cell("td", cellAt(row, index), index)),
      ),
    );
  const rows = pipe(block.rows, Arr.map(rowOf));
  const table = el("table", {}, el("thead", {}, head), el("tbody", {}, rows));
  return el("div", { class: "table" }, table);
};
