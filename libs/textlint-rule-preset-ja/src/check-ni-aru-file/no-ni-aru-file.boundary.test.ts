import { createLinter } from "textlint";
import { describe, expect, test } from "vite-plus/test";

import { readingsFrom } from "#/lint-markdown.test.fixture.ts";

import { noNiAruFile } from "./no-ni-aru-file.ts";

/** @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.second-paragraph-line */
const SECOND_PARAGRAPH_LINE = 3;

const textsOf = readingsFrom(createLinter, noNiAruFile, ({ message }) => message);

const linesOf = readingsFrom(createLinter, noNiAruFile, ({ loc }) => loc.start.line);

/** @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.flagged */
const FLAGGED = [
  ["詳細は [foo.md](references/foo.md) にある。\n"],
  ["詳細は[`foo`](../references/foo.md)にある。\n"],
  ["設定は `config/app.json` にある。\n"],
  ["詳細は README.md にある。\n"],
  ["- 有料機能を外すときの前提は [paid-features.md](references/paid-features.md) にある。\n"],
  [
    "色の使い方は [palette.md](palette.md)、各系統の描き方は [schematic.md](schematic.md) にある。\n",
  ],
  ["理由は `made-refine.md` にあります。\n"],
  ["描き方は [a.md](a.md)、[b.md](b.md)、[c.md](c.md) にある。\n"],
  ["図は [a.md](a.md) と [b.md](b.md) にある。\n"],
  ["手順は [setup.md](setup.md) にある\n"],
  ["詳細はREADME.mdにある。\n"],
  ["詳細は **README.md** にある。\n"],
  ["設定は「`config/app.json`」にある。\n"],
  ["- 手順を読む。\n  `setup` の詳細は README.md にある。\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.allowed */
const ALLOWED = [
  ["詳細は [foo.md](references/foo.md) に書いてある。\n"],
  ["詳細は [foo.md](references/foo.md) を読む。\n"],
  ["`settings.json` は `~/.claude/` にある。\n"],
  ["`foo.ts` の定義は `bar.ts` にある。\n"],
  ["ソースは `src/` にある。\n"],
  ["ドメインは `masseater.dev` にある。\n"],
  ["公式の説明は [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust) にある。\n"],
  ["`foo.ts` にある関数を呼ぶ。\n"],
  ["詳細は [foo.md](foo.md) にあるものを使う。\n"],
  ["[foo.md](foo.md) にある。\n"],
  ["```\n詳細は foo.md にある。\n```\n"],
  ["詳細は [foo.md](https://example.com/foo.md) にある。\n"],
  ["詳細は foo.md5 にある。\n"],
] as const;

describe("no-ni-aru-file", () => {
  test.each(FLAGGED)("flags %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([expect.stringContaining("にある")]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) => expect(textsOf(text)).resolves.toStrictEqual([]));

  test("suggests a natural phrasing", () =>
    expect(textsOf("詳細は [foo.md](foo.md) にある。\n")).resolves.toStrictEqual([
      expect.stringContaining("に書いてある"),
    ]));

  test("reports the line of the sentence", () =>
    expect(linesOf("最初の文はここで終わる。\n\n詳細は foo.md にある。\n")).resolves.toStrictEqual([
      SECOND_PARAGRAPH_LINE,
    ]));
});
