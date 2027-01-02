import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintMessage } from "@textlint/types";
import { Array as Arr, Effect, Record as Rec, String as Str, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, test } from "vite-plus/test";

import { preset } from "./textlint-rule-preset-ja.ts";

/** @hime5 textlint-rule-preset-ja.test.index.file */
const FILE = "doc.md";

/** @hime5 textlint-rule-preset-ja.test.index.second-paragraph-line */
const SECOND_PARAGRAPH_LINE = 3;

/** @hime5 textlint-rule-preset-ja.test.index.enabled */
const ENABLED = pipe(
  preset.rules,
  Rec.collect((ruleId, rule) => ({ ruleId, rule, options: true })),
);

/** @hime5 textlint-rule-preset-ja.test.index.linter */
const linter = Effect.map(Effect.promise(loadBuiltinPlugins), (builtIn) =>
  createLinter({
    descriptor: new TextlintKernelDescriptor({
      rules: ENABLED,
      filterRules: [],
      plugins: builtIn.toKernelOptions().plugins ?? [],
    }),
  }),
);

const readings =
  <Reading>(rule: keyof typeof preset.rules, read: (message: TextlintMessage) => Reading) =>
  (text: string): Promise<readonly Reading[]> =>
    linter.pipe(
      Effect.flatMap((loaded) => Effect.promise(() => loaded.lintText(text, FILE))),
      Effect.map(({ messages }) =>
        pipe(
          messages,
          Arr.filter(({ ruleId }) => ruleId === rule),
          Arr.map(read),
        ),
      ),
      Effect.runPromise,
    );

const messageOf = ({ message }: TextlintMessage): string => message;

const lineOf = ({ loc }: TextlintMessage): number => loc.start.line;

/** @hime5 textlint-rule-preset-ja.test.index.checks */
const CHECKS: readonly {
  readonly rule: keyof typeof preset.rules;
  readonly advice: string;
  readonly flagged: readonly string[];
  readonly allowed: readonly string[];
}[] = [
  {
    rule: "no-topic-comma",
    advice: "短い主題",
    flagged: [
      "人は、考える。\n",
      "OSSでは、作者が決める。\n",
      "厚生労働省は、偽装請負を説明した。\n",
      "ビルドは、各パッケージを依存の順に並列で動かす。\n",
      "手順は、`setup(a, b)` を呼んでから進める。\n",
      "`build` は、依存の順に動く。\n",
      "「夜、海」は、代表作だ。\n",
      "調査会社は、遅れの原因を人のやり取りだと述べている[^survey]。\n\n[^survey]: 調査\n",
      "## 人は、考える\n",
      "- 人は、考える\n",
    ],
    allowed: [
      "人は考える。\n",
      "消したくない場合は、直前の行にコメントを記載すること。\n",
      "前と同じことも、プロンプトの調整でできそう。\n",
      "作者は Bart で、オランダの会社 Fallow B.V. が開発している。\n",
      "証明は受け入れ、人間は中身を確かめる。\n",
      "10年かかって、never 型 `!` が安定化した。\n",
      "速さ、軽さ、静けさを、\n",
      "ボトルネック、人のやり取り。\n",
      "厚生労働省「偽装請負とは、どのようなことをいいますか」\n",
      "「日米同盟は、我が国の外交・安全保障の基軸です」\n",
      "> 人手不足は、人口減少社会の最大の課題です。\n",
      "本文に注を付けた。[^paper]\n\n[^paper]: 人は、考える。\n",
      "| a |\n| - |\n| 人は、考える。 |\n",
    ],
  },
  {
    rule: "no-koto-ga-dekiru",
    advice: "可能の形",
    flagged: [
      "設定で対象を絞ることができる。\n",
      "この値は使うことができない。\n",
      "証明書を置き換えることができます。\n",
      "タグはパス単位で割り当てることができ、`<name>` も使える。\n",
      "友人には理解させることができなかった。\n",
      "値を読み取ることが出来る。\n",
      "対象を**絞ること**ができる。\n",
      "設定を足す（対象を絞ることができる）。\n",
      "## 対象を絞ることができる\n",
      "- 対象を絞ることができる\n",
    ],
    allowed: [
      "設定で対象を絞れる。\n",
      "設定で対象を確認することができる。\n",
      "同じことができる。\n",
      "知ることでできる範囲が広がる。\n",
      "もうそれを省くことはできない。\n",
      "端末どうしで直接つなぐこともできる。\n",
      "「絞ることができる」とは書かない。\n",
      "`絞ることができる` を探す。\n",
      "> 対象を絞ることができる。\n",
    ],
  },
  {
    rule: "no-nowa-karada",
    advice: "理由を先に書いて",
    flagged: [
      "遅いのは通信が多いからだ。\n",
      "遅いのは、通信が多いからです。\n",
      "キューが残るのは、本文を転送できないためである。\n",
      "重要なのは速さのためです。\n",
      "届かない値を置いたのは、手を止めないようにするためだった[^kauche]。\n\n[^kauche]: 出典\n",
      "よく使われるのは無料だからだろう。\n",
      "仕組みが先に来るのは、規則はスキップできても、検査はスキップできないからだ。\n",
      "設定を変えた（遅いのは通信が多いからだ）。\n",
      "## 遅いのは通信が多いからだ\n",
      "- 遅いのは通信が多いからだ\n",
    ],
    allowed: [
      "通信が多いので遅い。\n",
      "遅い理由は通信が多いからだ。\n",
      "並べるのは簡単で、理由は一覧が短いからだ。\n",
      "始まるのは東京からだ。\n",
      "遅いのは体だ。\n",
      "安全なのは変化が多いからであり、変化しないからではない。\n",
      "遅いのは通信が多いからだと考えた。\n",
      "「遅いのは通信が多いからだ」とは書かない。\n",
      "> 遅いのは通信が多いからだ。\n",
    ],
  },
  {
    rule: "no-ni-aru-file",
    advice: "に書いてある",
    flagged: [
      "詳細は [foo.md](references/foo.md) にある。\n",
      "詳細は[`foo`](../references/foo.md)にある。\n",
      "設定は `config/app.json` にある。\n",
      "詳細は README.md にある。\n",
      "- 有料機能を外すときの前提は [paid-features.md](references/paid-features.md) にある。\n",
      "色の使い方は [palette.md](palette.md)、各系統の描き方は [schematic.md](schematic.md) にある。\n",
      "理由は `made-refine.md` にあります。\n",
      "描き方は [a.md](a.md)、[b.md](b.md)、[c.md](c.md) にある。\n",
      "図は [a.md](a.md) と [b.md](b.md) にある。\n",
      "手順は [setup.md](setup.md) にある\n",
      "詳細はREADME.mdにある。\n",
      "詳細は **README.md** にある。\n",
      "設定は「`config/app.json`」にある。\n",
      "- 手順を読む。\n  `setup` の詳細は README.md にある。\n",
      "詳細は手順書.mdにある。\n",
      "その手順は、設定手順.mdにある。\n",
      "詳細は setup手順.md にある。\n",
      "詳細はsetup手順.mdにある。\n",
      "詳細は `手順書.md` にある。\n",
      "詳細は [手順書.md](手順書.md) にある。\n",
      "詳細は `setup手順.md` にある。\n",
      "詳細は [setup手順.md](setup手順.md) にある。\n",
      "詳細は .env にある。\n",
      "詳細は `.env` にある。\n",
      "詳細は [.env](.env) にある。\n",
      "詳細は [README.md][readme] にある。\n\n[readme]: README.md\n",
      "詳細は [README.md][] にある。\n\n[README.md]: README.md\n",
      "詳細は [README.md] にある。\n\n[README.md]: README.md\n",
      "[my ref]: README.md\n\n詳細は [README.md][ My  REF ] にある。\n",
      "詳細は [README.md][ref] にある。\n\n[ref]: README.md\n[ref]: https://example.com/README.md\n",
    ],
    allowed: [
      "詳細は [foo.md](references/foo.md) に書いてある。\n",
      "詳細は [foo.md](references/foo.md) を読む。\n",
      "`settings.json` は `~/.claude/` にある。\n",
      "`foo.ts` の定義は `bar.ts` にある。\n",
      "ソースは `src/` にある。\n",
      "ドメインは `masseater.dev` にある。\n",
      "公式の説明は [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust) にある。\n",
      "`foo.ts` にある関数を呼ぶ。\n",
      "詳細は [foo.md](foo.md) にあるものを使う。\n",
      "[foo.md](foo.md) にある。\n",
      "```\n詳細は foo.md にある。\n```\n",
      "詳細は [foo.md](https://example.com/foo.md) にある。\n",
      "詳細は foo.md5 にある。\n",
      "詳細は後半にある。\n",
      "原因は設定にある。\n",
      "値は 3.5 にある。\n",
      "詳細は [README.md][missing] にある。\n",
      "詳細は [README.md][ref] にある。\n\n[ref]: https://example.com/README.md\n[ref]: README.md\n",
    ],
  },
];

describe.each(CHECKS)("$rule", ({ rule, advice, flagged, allowed }) => {
  test.each(flagged)("flags %j", (text) =>
    expect(readings(rule, messageOf)(text)).resolves.toStrictEqual([
      expect.stringContaining(advice),
    ]),
  );

  test.each(allowed)("leaves %j alone", (text) =>
    expect(readings(rule, messageOf)(text)).resolves.toStrictEqual([]),
  );
});

describe("no-ni-aru-file links", () => {
  test.each([
    ["a malformed link", "詳細は [foo](http://[) にある。\n"],
    ["a protocol-relative link", "詳細は [foo](//example.com/foo.md) にある。\n"],
    ["a file URL", "詳細は [foo](file:///foo.md) にある。\n"],
  ])("leaves %s alone", (_name, text) =>
    expect(readings("no-ni-aru-file", messageOf)(text)).resolves.toStrictEqual([]),
  );
});

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.dot-advice */
const DOT_ADVICE = "中黒で区切るか";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.sentences */
const SENTENCES = [
  "ボトルネック、人のやり取り。\n",
  "ボトルネック、人のやり取り[^survey]。\n\n[^survey]: 調査\n",
  "代表作は『夜、海』、『朝』。\n",
  "**ボトルネック**、人の*やり取り*。\n",
  "- 手順を読む。\n  [課題](a.md)、速度。\n",
  "手順を読む。\n  **課題**、速度。\n",
  "課題、速度！\n",
  "- 依存は 1 つ、設定は 0 件\n",
  "- 速さを測る、課題\n",
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.lists */
const LISTS = [
  "必要な項目（名前、版、説明）を書く。\n",
  "設定を変えた（理由、互換性）。\n",
  "設定を変えた(理由、互換性)。\n",
  "設定を変えた（理由「互換性」、速度）。\n",
  "## 課題、速度\n",
  "- `/** @stability experimental */`、`/** @stability unstable */`\n",
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.allowed */
const ALLOWED = [
  "ボトルネックは人のやり取りだった。\n",
  "必要な項目（名前・版・説明）を書く。\n",
  "## 課題・速度\n",
  "速さ、軽さ、静けさを、\n",
  "設定を変えたので、再起動した。\n",
  "[手順、詳細](https://example.com/a,b) を読んだ。\n",
  "[手順、詳細](https://example.com/wiki/A_(b)) を読んだ。\n",
  "[手順、詳細](<https://example.com/a (b)>) を読んだ。\n",
  "**遅れ、理由**を本文で説明した。\n",
  "『カラオケにいく、シュルクとライン』を作った。\n",
  "代表作は『夜（海、空）』だ。\n",
  "本人は「速く、軽く」と書いた。\n",
  "本文に注を付けた。[^paper]\n\n[^paper]: 山田「遅れの原因」技術評論社、2026年。\n",
  "調査会社は遅れの原因を、人のやり取りだと述べている[^survey]。\n\n[^survey]: 調査\n",
  "作者は Bart で、オランダの会社 Fallow B.V. が開発している。\n",
  "10年かかって、never 型 `!` が安定化した。\n",
  "消したくない場合は、直前の行にコメントを記載すること。\n",
  "公開レジストリが遅い、止まっているときもインストールできるようにするため。\n",
  "前と同じことも、プロンプトの調整でできそう。\n",
  "> 2 画目は大きなストローク。右へ曲がり、深いボウルのような曲線へ移行。\n",
  "> # 課題、速度\n",
  "> - ## 課題、速度\n",
  "本文に注を付けた。[^paper]\n\n[^paper]: # 課題、速度\n",
  "| a |\n| - |\n| 課題、速度。 |\n",
  "設定の値は `a、b` の一覧。\n",
  "証明は受け入れ、人間は「モデル（命題）が仕様と合っているか」を確かめる。\n",
  "段落が続いたら、疎の段落（「一行の固定」のいずれか）を挟む。\n",
  "新曲「再放送、再ロウド。」の MV は彼らが手がけた。\n",
  "始動した（[KAI-YOU](https://example.com/a)）。新曲「再放送、再ロウド。」の MV は彼らが手がけた。\n",
  "始動した。新曲「再放送、再ロウド。」の MV は [彼ら](../a.md) が手がけた（[記事「再放送、再ロウド。」](../b.md)）。\n",
] as const;

const sentenceEndsOf = readings("no-taigendome", messageOf);

describe("no-taigendome", () => {
  test.each(SENTENCES)("asks for a predicate in %j", (text) =>
    expect(sentenceEndsOf(text)).resolves.toStrictEqual([expect.not.stringContaining(DOT_ADVICE)]),
  );

  test.each(LISTS)("offers a middle dot for the nouns listed in %j", (text) =>
    expect(sentenceEndsOf(text)).resolves.toStrictEqual([expect.stringContaining(DOT_ADVICE)]),
  );

  test.each(ALLOWED)("leaves %j alone", (text) =>
    expect(sentenceEndsOf(text)).resolves.toStrictEqual([]),
  );

  test("a sentence and the list in its parentheses are reported apart", () =>
    expect(sentenceEndsOf("ボトルネック、人のやり取り（名前、版）。\n")).resolves.toStrictEqual([
      expect.not.stringContaining(DOT_ADVICE),
      expect.stringContaining(DOT_ADVICE),
    ]));

  test("reports the sentence where the source has it", () => {
    const text = "速い。課題&amp;速度、理由。遅い。\n";
    const sourceOf = ({ range: [start, end] }: TextlintMessage): string =>
      Str.slice(start, end)(text);

    return expect(readings("no-taigendome", sourceOf)(text)).resolves.toStrictEqual([
      "課題&amp;速度、理由。",
    ]);
  });
});

test.each([
  { rule: "no-taigendome", sentence: "次の段落、まとめ。" },
  { rule: "no-ni-aru-file", sentence: "詳細は foo.md にある。" },
] as const)("$rule reports the line of the sentence", ({ rule, sentence }) =>
  expect(
    readings(rule, lineOf)(`最初の文はここで終わる。\n\n${sentence}\n`),
  ).resolves.toStrictEqual([SECOND_PARAGRAPH_LINE]),
);
