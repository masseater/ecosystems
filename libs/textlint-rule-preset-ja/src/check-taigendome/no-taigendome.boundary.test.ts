import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintKernelPlugin } from "@textlint/kernel";
import type { TextlintMessage } from "@textlint/types";
import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, test } from "vite-plus/test";

import { noTaigendome } from "./no-taigendome.ts";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.markdown */
const MARKDOWN = "doc.md";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.slide */
const SLIDE = "slide.tsx";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.markdown-plugin */
const MARKDOWN_PLUGIN = "@textlint/textlint-plugin-markdown";

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.second-paragraph-line */
const SECOND_PARAGRAPH_LINE = 3;

const readsSlides = (plugin: TextlintKernelPlugin): TextlintKernelPlugin => {
  if (plugin.pluginId !== MARKDOWN_PLUGIN) {
    return plugin;
  }
  return { ...plugin, options: { extensions: [".tsx"] } };
};

const pluginsOf = (
  builtIn: Awaited<ReturnType<typeof loadBuiltinPlugins>>,
): readonly TextlintKernelPlugin[] =>
  pipe(builtIn.toKernelOptions().plugins ?? [], Arr.map(readsSlides));

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.linter */
const linter = Effect.map(Effect.promise(loadBuiltinPlugins), (builtIn) =>
  createLinter({
    descriptor: new TextlintKernelDescriptor({
      rules: [{ ruleId: "no-taigendome", rule: noTaigendome, options: true }],
      filterRules: [],
      plugins: [...pluginsOf(builtIn)],
    }),
  }),
);

const messagesOf = (
  text: string,
  filePath: string = MARKDOWN,
): Effect.Effect<readonly TextlintMessage[]> =>
  linter.pipe(
    Effect.flatMap((loaded) => Effect.promise(() => loaded.lintText(text, filePath))),
    Effect.map((result) => result.messages),
  );

const isTopicMessage = Str.includes("短い主題");

const check = <Value>(found: Effect.Effect<Value>, assert: (value: Value) => void): Promise<void> =>
  Effect.runPromise(found.pipe(Effect.map(assert)));

const textsOf = (text: string, filePath?: string): Effect.Effect<readonly string[]> =>
  messagesOf(text, filePath).pipe(
    Effect.map((messages) =>
      pipe(
        messages,
        Arr.map((message) => message.message),
      ),
    ),
  );

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.flagged */
const FLAGGED = [
  ["ボトルネック、人のやり取り。\n"],
  ["## 課題、速度\n"],
  ["設定を変えた（理由、互換性）。\n"],
  ["ボトルネック、人のやり取り[^survey]。\n\n[^survey]: 調査\n"],
  ["代表作は『夜、海』、『朝』。\n"],
  ["設定を変えた(理由、互換性)。\n"],
  ["**ボトルネック**、人の*やり取り*。\n"],
  ["設定を変えた（理由「互換性」、速度）。\n"],
  ["- 手順を読む。\n  [課題](a.md)、速度。\n"],
  ["手順を読む。\n  **課題**、速度。\n"],
] as const;

/** @hime5 textlint-rule-preset-ja.test.no-taigendome.allowed */
const ALLOWED = [
  ["ボトルネックは人のやり取りだった。\n"],
  ["速さ、軽さ、静けさを、\n"],
  ["設定を変えたので、再起動した。\n"],
  ["[手順、詳細](https://example.com/a,b) を読んだ。\n"],
  ["[手順、詳細](https://example.com/wiki/A_(b)) を読んだ。\n"],
  ["[手順、詳細](<https://example.com/a (b)>) を読んだ。\n"],
  ["人は、考える。\n"],
  ["『カラオケにいく、シュルクとライン』を作った。\n"],
  ["代表作は『夜（海、空）』だ。\n"],
  ["本人は「速く、軽く」と書いた。\n"],
  ["本文に注を付けた。[^paper]\n\n[^paper]: 山田「遅れの原因」技術評論社、2026年。\n"],
  ["調査会社は、遅れの原因を人のやり取りだと述べている[^survey]。\n\n[^survey]: 調査\n"],
  ["作者は Bart で、オランダの会社 Fallow B.V. が開発している。\n"],
  ["10年かかって、never 型 `!` が安定化した。\n"],
  ["消したくない場合は、直前の行にコメントを記載すること。\n"],
  ["公開レジストリが遅い、止まっているときもインストールできるようにするため。\n"],
  ["前と同じことも、プロンプトの調整でできそう。\n"],
  ["> 2 画目は大きなストローク。右へ曲がり、深いボウルのような曲線へ移行。\n"],
  ["> # 課題、速度\n"],
  ["> - ## 課題、速度\n"],
  ["本文に注を付けた。[^paper]\n\n[^paper]: # 課題、速度\n"],
  ["手順は、`setup(a, b)` を呼んでから進める。\n"],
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
  test.each(FLAGGED)("flags %j", (text) =>
    check(textsOf(text), (messages) => {
      expect(messages).toStrictEqual([expect.stringContaining("体言止め")]);
    }),
  );

  test.each(ALLOWED)("leaves %j alone in Markdown", (text) =>
    check(textsOf(text), (messages) => {
      expect(messages).toStrictEqual([]);
    }),
  );

  test("reports the line of the sentence", () =>
    check(messagesOf("最初の文はここで終わる。\n\n次の段落、まとめ。\n"), (messages) => {
      expect(
        pipe(
          messages,
          Arr.map((message) => message.loc.start.line),
        ),
      ).toStrictEqual([SECOND_PARAGRAPH_LINE]);
    }));
});

describe("no-taigendome on a slide", () => {
  test.each([["人は、考える。\n"], ["厚生労働省は、偽装請負を説明した。\n"]])(
    "flags the short topic lead of %j",
    (text) =>
      check(textsOf(text, SLIDE), (messages) => {
        expect(messages).not.toStrictEqual([]);
        expect(pipe(messages, Arr.every(isTopicMessage))).toBe(true);
      }),
  );

  test.each([
    ["課題&amp;速度、理由。\n", "課題&amp;速度、理由。"],
    ["| a |\n| - |\n| 速い。課題、速度。遅い。 |\n", "課題、速度。"],
    ["| a |\n| - |\n| 速い。課題&amp;速度、理由。 |\n", "速い。課題&amp;速度、理由。"],
  ])("reports the noun ending of %j once, where the source has it", (text, reported) =>
    check(messagesOf(text, SLIDE), (messages) => {
      expect(
        pipe(
          messages,
          Arr.map(({ range: [start, end] }) => Str.slice(start, end)(text)),
        ),
      ).toStrictEqual([reported]);
    }),
  );

  test.each([
    ["厚生労働省「偽装請負とは、どのようなことをいいますか」\n"],
    ["「日米同盟は、我が国の外交・安全保障の基軸です」\n"],
    ["> 人手不足は、人口減少社会の最大の課題です。\n"],
    ["> 物価上昇率は、現在、G7の中で最も低い。ボトルネック、人のやり取り。\n"],
    ["**遅れ、理由**を本文で説明した。\n"],
  ])("leaves the quotation %j alone", (text) =>
    check(textsOf(text, SLIDE), (messages) => {
      expect(messages).toStrictEqual([]);
    }),
  );
});
