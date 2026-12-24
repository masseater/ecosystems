import { Array as Arr, Option, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { Blocks } from "./content.ts";
import type { Inline } from "./inline.ts";
import type { Block } from "./lines.ts";
import { parseMarkdown } from "./markdown.ts";

const text = (value: string): readonly Inline[] => [{ type: "text", text: value }];

const paragraph = (value: string): Block => ({ type: "paragraph", content: text(value) });

const htmlOf = (source: string): string =>
  Blocks(parseMarkdown(source), { resolve: (href) => href, idOf: () => Option.none() }).html;

describe("parseMarkdown", () => {
  it("keeps a bullet list and a following numbered list apart", () => {
    const blocks = parseMarkdown("- a\n  - b\n- c\n\n1. one\n2. two");

    expect(
      pipe(
        blocks,
        Arr.map((block) => block.type === "list" && block.ordered),
      ),
    ).toStrictEqual([false, true]);
  });

  it("turns a GitHub alert into a callout", () => {
    expect(parseMarkdown("> [!WARNING]\n> careful")).toStrictEqual([
      { type: "callout", kind: "warning", children: [paragraph("careful")] },
    ]);
  });

  it("reads a table with alignment and an escaped pipe", () => {
    expect(parseMarkdown("| a | b |\n| :-- | --: |\n| x \\| y | 1 |")).toStrictEqual([
      {
        type: "table",
        align: ["left", "right"],
        head: [text("a"), text("b")],
        rows: [[text("x | y"), text("1")]],
      },
    ]);
  });

  it("joins Japanese lines without a space and English lines with one", () => {
    expect(parseMarkdown("日本語の\n文章\n\nan\nexample")).toStrictEqual([
      paragraph("日本語の文章"),
      paragraph("an example"),
    ]);
  });

  it("leaves underscores inside words alone", () => {
    expect(parseMarkdown("snake_case_name")).toStrictEqual([paragraph("snake_case_name")]);
  });

  it("joins the lines around a bold word by the letters next to the break", () => {
    expect(htmlOf("日本**語**\nの文\n\nbold **word**\nnext")).toBe(
      "<p>日本<strong>語</strong>の文</p>\n<p>bold <strong>word</strong> next</p>",
    );
  });
});

/** @hime5 calduren.site.markdown.test.kept */
const KEPT: readonly (readonly [string, string])[] = [
  ["## 1. はじめに", "<h2>1. はじめに</h2>"],
  ["## - a", "<h2>- a</h2>"],
  ["a  \nb", "<p>a<br>b</p>"],
  ["a\\\nb", "<p>a<br>b</p>"],
  ["> あ\n> い", "<blockquote><p>あい</p></blockquote>"],
  ["> **a\n> b**", "<blockquote><p><strong>a b</strong></p></blockquote>"],
  ["> [!NOTE]\n> a\n> b", "a b</p>"],
  ["[x][Ref]\n\n[ref]: https://example.com/", '<p><a href="https://example.com/">x</a></p>'],
  ["![x][ref]\n\n[ref]: a.png", '<p><img src="a.png" alt="x" loading="lazy"></p>'],
  ["| a | b |\n| - | - |\n| - | 1. |", "<td>-</td><td>1.</td>"],
  ["| a |\n| - |\n| # x |", "<td># x</td>"],
  ["- [x] a\n- [ ] b", '<li><input type="checkbox" disabled checked>a</li>'],
  ["- [x] a\n- [ ] b", '<li><input type="checkbox" disabled>b</li>'],
];

describe("parseMarkdown and Blocks", () => {
  it.each(KEPT)("keeps what %j says", (source, html) => {
    expect(htmlOf(source)).toContain(html);
  });

  it("shows footnotes at the end, numbered by their first mention", () => {
    const html = htmlOf("a[^y] b[^x] c[^y]\n\n[^x]: ex\n[^y]: why");

    expect(html).toContain('a<sup><a href="#fn:1" id="fnref:1">1</a></sup>');
    expect(html).toContain('c<sup><a href="#fn:1">1</a></sup>');
    expect(html).toContain('<li id="fn:1"><p>why</p><a href="#fnref:1"');
    expect(html).toContain('<li id="fn:2"><p>ex</p><a href="#fnref:2"');
  });
});
