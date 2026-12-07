import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintKernelPlugin } from "@textlint/kernel";
import type { TextlintMessage } from "@textlint/types";
import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, test } from "vite-plus/test";

import { noTaigendome } from "./no-taigendome.ts";

/**
 * Default file path that makes textlint parse a sample as Markdown.
 * @hime5 textlint-rule-preset-ja.test.no-taigendome.markdown
 */
const MARKDOWN = "doc.md";

/**
 * File path that makes textlint parse a sample as a TSX slide.
 * @hime5 textlint-rule-preset-ja.test.no-taigendome.slide
 */
const SLIDE = "slide.tsx";

/**
 * Plugin id of the built-in Markdown processor that the test extends to slides.
 * @hime5 textlint-rule-preset-ja.test.no-taigendome.markdown-plugin
 */
const MARKDOWN_PLUGIN = "@textlint/textlint-plugin-markdown";

/**
 * Line where the flagged sentence of the second paragraph starts, used to check the reported
 * position.
 * @hime5 textlint-rule-preset-ja.test.no-taigendome.second-paragraph-line
 */
const SECOND_PARAGRAPH_LINE = 3;

/** Makes the Markdown processor also accept .tsx files so slide text is checked. */
const readsSlides = (plugin: TextlintKernelPlugin): TextlintKernelPlugin => {
  if (plugin.pluginId !== MARKDOWN_PLUGIN) {
    return plugin;
  }
  return { ...plugin, options: { extensions: [".tsx"] } };
};

/** Lists textlint's built-in processors with the Markdown one widened to slides. */
const pluginsOf = (
  builtIn: Awaited<ReturnType<typeof loadBuiltinPlugins>>,
): readonly TextlintKernelPlugin[] =>
  pipe(builtIn.toKernelOptions().plugins ?? [], Arr.map(readsSlides));

/**
 * Textlint instance that runs only the noun-ending rule over Markdown and slides.
 * @hime5 textlint-rule-preset-ja.test.no-taigendome.linter
 */
const linter = Effect.map(Effect.promise(loadBuiltinPlugins), (builtIn) =>
  createLinter({
    descriptor: new TextlintKernelDescriptor({
      rules: [{ ruleId: "no-taigendome", rule: noTaigendome, options: true }],
      filterRules: [],
      plugins: [...pluginsOf(builtIn)],
    }),
  }),
);

/** Lints a text as the given file and returns the reported messages. */
const messagesOf = (
  text: string,
  filePath: string = MARKDOWN,
): Effect.Effect<readonly TextlintMessage[]> =>
  linter.pipe(
    Effect.flatMap((loaded) => Effect.promise(() => loaded.lintText(text, filePath))),
    Effect.map((result) => result.messages),
  );

/** Tells whether a message is the one about a short topic phrase. */
const isTopicMessage = Str.includes("短い主題");

/** Runs an Effect and applies the assertion to its result, so a test can return the promise. */
const check = <Value>(found: Effect.Effect<Value>, assert: (value: Value) => void): Promise<void> =>
  Effect.runPromise(found.pipe(Effect.map(assert)));

/** Lints a text and returns only the wording of each reported message. */
const textsOf = (text: string, filePath?: string): Effect.Effect<readonly string[]> =>
  messagesOf(text, filePath).pipe(
    Effect.map((messages) =>
      pipe(
        messages,
        Arr.map((message) => message.message),
      ),
    ),
  );

describe("no-taigendome", () => {
  test.each([
    ["ボトルネック、人のやり取り。\n"],
    ["## 課題、速度\n"],
    ["設定を変えた（理由、互換性）。\n"],
    ["ボトルネック、人のやり取り[^survey]。\n\n[^survey]: 調査\n"],
    ["代表作は『夜、海』、『朝』。\n"],
  ])("flags %j", (text) =>
    check(textsOf(text), (messages) => {
      expect(messages).toStrictEqual([expect.stringContaining("体言止め")]);
    }),
  );

  test.each([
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
  ])("leaves %j alone in Markdown", (text) =>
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
    ["厚生労働省「偽装請負とは、どのようなことをいいますか」\n"],
    ["「日米同盟は、我が国の外交・安全保障の基軸です」\n"],
    ["> 人手不足は、人口減少社会の最大の課題です。\n"],
    ["> 物価上昇率は、現在、G7の中で最も低い。ボトルネック、人のやり取り。\n"],
  ])("leaves the quotation %j alone", (text) =>
    check(textsOf(text, SLIDE), (messages) => {
      expect(messages).toStrictEqual([]);
    }),
  );
});
