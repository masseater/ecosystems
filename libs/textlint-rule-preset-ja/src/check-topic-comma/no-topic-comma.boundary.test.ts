import { createLinter } from "textlint";
import { describe, expect, test } from "vite-plus/test";

import { readingsFrom } from "#/lint-markdown.test.fixture.ts";

import { noTopicComma } from "./no-topic-comma.ts";

const textsOf = readingsFrom(createLinter, noTopicComma, ({ message }) => message);

/** @hime5 textlint-rule-preset-ja.test.no-topic-comma.flagged */
const FLAGGED = [
  ["人は、考える。\n"],
  ["OSSでは、作者が決める。\n"],
  ["厚生労働省は、偽装請負を説明した。\n"],
  ["ビルドは、各パッケージを依存の順に並列で動かす。\n"],
  ["手順は、`setup(a, b)` を呼んでから進める。\n"],
  ["`build` は、依存の順に動く。\n"],
  ["「夜、海」は、代表作だ。\n"],
  ["調査会社は、遅れの原因を人のやり取りだと述べている[^survey]。\n\n[^survey]: 調査\n"],
  ["## 人は、考える\n"],
  ["- 人は、考える\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-topic-comma.allowed */
const ALLOWED = [
  ["人は考える。\n"],
  ["消したくない場合は、直前の行にコメントを記載すること。\n"],
  ["前と同じことも、プロンプトの調整でできそう。\n"],
  ["作者は Bart で、オランダの会社 Fallow B.V. が開発している。\n"],
  ["証明は受け入れ、人間は中身を確かめる。\n"],
  ["10年かかって、never 型 `!` が安定化した。\n"],
  ["速さ、軽さ、静けさを、\n"],
  ["ボトルネック、人のやり取り。\n"],
  ["厚生労働省「偽装請負とは、どのようなことをいいますか」\n"],
  ["「日米同盟は、我が国の外交・安全保障の基軸です」\n"],
  ["> 人手不足は、人口減少社会の最大の課題です。\n"],
  ["本文に注を付けた。[^paper]\n\n[^paper]: 人は、考える。\n"],
  ["| a |\n| - |\n| 人は、考える。 |\n"],
] as const;

describe("no-topic-comma", () => {
  test.each(FLAGGED)("flags %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([expect.stringContaining("短い主題")]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) => expect(textsOf(text)).resolves.toStrictEqual([]));
});
