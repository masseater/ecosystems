import { createLinter } from "textlint";
import { describe, expect, test } from "vite-plus/test";

import { readingsFrom } from "#/lint-markdown.test.fixture.ts";

import { noNowaKarada } from "./no-nowa-karada.ts";

const textsOf = readingsFrom(createLinter, noNowaKarada, ({ message }) => message);

/** @hime5 textlint-rule-preset-ja.test.no-nowa-karada.flagged */
const FLAGGED = [
  ["遅いのは通信が多いからだ。\n"],
  ["遅いのは、通信が多いからです。\n"],
  ["キューが残るのは、本文を転送できないためである。\n"],
  ["重要なのは速さのためです。\n"],
  ["届かない値を置いたのは、手を止めないようにするためだった[^kauche]。\n\n[^kauche]: 出典\n"],
  ["よく使われるのは無料だからだろう。\n"],
  ["仕組みが先に来るのは、規則はスキップできても、検査はスキップできないからだ。\n"],
  ["設定を変えた（遅いのは通信が多いからだ）。\n"],
  ["## 遅いのは通信が多いからだ\n"],
  ["- 遅いのは通信が多いからだ\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-nowa-karada.allowed */
const ALLOWED = [
  ["通信が多いので遅い。\n"],
  ["遅い理由は通信が多いからだ。\n"],
  ["並べるのは簡単で、理由は一覧が短いからだ。\n"],
  ["始まるのは東京からだ。\n"],
  ["遅いのは体だ。\n"],
  ["安全なのは変化が多いからであり、変化しないからではない。\n"],
  ["遅いのは通信が多いからだと考えた。\n"],
  ["「遅いのは通信が多いからだ」とは書かない。\n"],
  ["> 遅いのは通信が多いからだ。\n"],
] as const;

describe("no-nowa-karada", () => {
  test.each(FLAGGED)("flags %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([expect.stringContaining("理由を先に書いて")]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) => expect(textsOf(text)).resolves.toStrictEqual([]));
});
