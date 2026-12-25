import { String as Str } from "effect";
import { createLinter } from "textlint";
import { describe, expect, test } from "vite-plus/test";

import { readingsFrom } from "#/lint-markdown.test.fixture.ts";

import { noTaigendome } from "./no-taigendome.ts";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.second-paragraph-line */
const SECOND_PARAGRAPH_LINE = 3;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.predicate-advice */
const PREDICATE_ADVICE = "主語と述語のある文に";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.dot-advice */
const DOT_ADVICE = "中黒で区切るか";

const textsOf = readingsFrom(createLinter, noTaigendome, ({ message }) => message);

const linesOf = readingsFrom(createLinter, noTaigendome, ({ loc }) => loc.start.line);

const sourcesOf = (text: string): Promise<readonly string[]> =>
  readingsFrom(createLinter, noTaigendome, ({ range: [start, end] }) =>
    Str.slice(start, end)(text),
  )(text);

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.sentences */
const SENTENCES = [
  ["ボトルネック、人のやり取り。\n"],
  ["ボトルネック、人のやり取り[^survey]。\n\n[^survey]: 調査\n"],
  ["代表作は『夜、海』、『朝』。\n"],
  ["**ボトルネック**、人の*やり取り*。\n"],
  ["- 手順を読む。\n  [課題](a.md)、速度。\n"],
  ["手順を読む。\n  **課題**、速度。\n"],
  ["課題、速度！\n"],
  ["- 依存は 1 つ、設定は 0 件\n"],
  ["- 速さを測る、課題\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.lists */
const LISTS = [
  ["必要な項目（名前、版、説明）を書く。\n"],
  ["設定を変えた（理由、互換性）。\n"],
  ["設定を変えた(理由、互換性)。\n"],
  ["設定を変えた（理由「互換性」、速度）。\n"],
  ["## 課題、速度\n"],
  ["- `/** @stability experimental */`、`/** @stability unstable */`\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.allowed */
const ALLOWED = [
  ["ボトルネックは人のやり取りだった。\n"],
  ["必要な項目（名前・版・説明）を書く。\n"],
  ["## 課題・速度\n"],
  ["速さ、軽さ、静けさを、\n"],
  ["設定を変えたので、再起動した。\n"],
  ["[手順、詳細](https://example.com/a,b) を読んだ。\n"],
  ["[手順、詳細](https://example.com/wiki/A_(b)) を読んだ。\n"],
  ["[手順、詳細](<https://example.com/a (b)>) を読んだ。\n"],
  ["**遅れ、理由**を本文で説明した。\n"],
  ["『カラオケにいく、シュルクとライン』を作った。\n"],
  ["代表作は『夜（海、空）』だ。\n"],
  ["本人は「速く、軽く」と書いた。\n"],
  ["本文に注を付けた。[^paper]\n\n[^paper]: 山田「遅れの原因」技術評論社、2026年。\n"],
  ["調査会社は遅れの原因を、人のやり取りだと述べている[^survey]。\n\n[^survey]: 調査\n"],
  ["作者は Bart で、オランダの会社 Fallow B.V. が開発している。\n"],
  ["10年かかって、never 型 `!` が安定化した。\n"],
  ["消したくない場合は、直前の行にコメントを記載すること。\n"],
  ["公開レジストリが遅い、止まっているときもインストールできるようにするため。\n"],
  ["前と同じことも、プロンプトの調整でできそう。\n"],
  ["> 2 画目は大きなストローク。右へ曲がり、深いボウルのような曲線へ移行。\n"],
  ["> # 課題、速度\n"],
  ["> - ## 課題、速度\n"],
  ["本文に注を付けた。[^paper]\n\n[^paper]: # 課題、速度\n"],
  ["| a |\n| - |\n| 課題、速度。 |\n"],
  ["設定の値は `a、b` の一覧。\n"],
  ["証明は受け入れ、人間は「モデル（命題）が仕様と合っているか」を確かめる。\n"],
  ["段落が続いたら、疎の段落（「一行の固定」のいずれか）を挟む。\n"],
  ["新曲「再放送、再ロウド。」の MV は彼らが手がけた。\n"],
  [
    "始動した（[KAI-YOU](https://example.com/a)）。新曲「再放送、再ロウド。」の MV は彼らが手がけた。\n",
  ],
  [
    "始動した。新曲「再放送、再ロウド。」の MV は [彼ら](../a.md) が手がけた（[記事「再放送、再ロウド。」](../b.md)）。\n",
  ],
] as const;

describe("no-taigendome", () => {
  test.each(SENTENCES)("asks for a predicate in %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([
      expect.stringMatching(new RegExp(`^(?!.*${DOT_ADVICE}).*${PREDICATE_ADVICE}`, "u")),
    ]),
  );

  test.each(LISTS)("offers a middle dot for the nouns listed in %j", (text) =>
    expect(textsOf(text)).resolves.toStrictEqual([expect.stringContaining(DOT_ADVICE)]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) => expect(textsOf(text)).resolves.toStrictEqual([]));

  test("a sentence and the list in its parentheses are reported apart", () =>
    expect(textsOf("ボトルネック、人のやり取り（名前、版）。\n")).resolves.toStrictEqual([
      expect.not.stringContaining(DOT_ADVICE),
      expect.stringContaining(DOT_ADVICE),
    ]));

  test("reports the line of the sentence", () =>
    expect(linesOf("最初の文はここで終わる。\n\n次の段落、まとめ。\n")).resolves.toStrictEqual([
      SECOND_PARAGRAPH_LINE,
    ]));

  test("reports the sentence where the source has it", () =>
    expect(sourcesOf("速い。課題&amp;速度、理由。遅い。\n")).resolves.toStrictEqual([
      "課題&amp;速度、理由。",
    ]));
});
