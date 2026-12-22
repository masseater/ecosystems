import { Array as Arr, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { parseInline } from "./inline.ts";
import { parseMarkdown } from "./markdown.ts";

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
      { type: "callout", kind: "warning", children: [{ type: "paragraph", text: "careful" }] },
    ]);
  });

  it("reads a table with alignment and an escaped pipe", () => {
    expect(parseMarkdown("| a | b |\n| :-- | --: |\n| x \\| y | 1 |")).toStrictEqual([
      { type: "table", align: ["left", "right"], head: ["a", "b"], rows: [["x | y", "1"]] },
    ]);
  });

  it("joins Japanese lines without a space and English lines with one", () => {
    expect(parseMarkdown("日本語の\n文章\n\nan\nexample")).toStrictEqual([
      { type: "paragraph", text: "日本語の文章" },
      { type: "paragraph", text: "an example" },
    ]);
  });

  it("leaves underscores inside words alone", () => {
    expect(parseInline("snake_case_name")).toStrictEqual([
      { type: "text", text: "snake_case_name" },
    ]);
  });
});
