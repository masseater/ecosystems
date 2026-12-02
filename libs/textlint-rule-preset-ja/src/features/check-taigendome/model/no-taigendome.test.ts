import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintMessage } from "@textlint/types";
import { Array as Arr, Effect, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, test } from "vite-plus/test";

import { noTaigendome } from "./no-taigendome.ts";

const MARKDOWN = "doc.md";
const SECOND_PARAGRAPH_LINE = 3;
const linter = Effect.map(Effect.promise(loadBuiltinPlugins), (builtIn) =>
  createLinter({
    descriptor: new TextlintKernelDescriptor({
      rules: [{ ruleId: "no-taigendome", rule: noTaigendome, options: true }],
      filterRules: [],
      plugins: builtIn.toKernelOptions().plugins ?? [],
    }),
  }),
);

const messagesOf = (text: string): Effect.Effect<readonly TextlintMessage[]> =>
  linter.pipe(
    Effect.flatMap((loaded) => Effect.promise(() => loaded.lintText(text, MARKDOWN))),
    Effect.map((result) => result.messages),
  );

const check = <Value>(found: Effect.Effect<Value>, assert: (value: Value) => void): Promise<void> =>
  Effect.runPromise(found.pipe(Effect.map(assert)));

const textsOf = (text: string): Effect.Effect<readonly string[]> =>
  messagesOf(text).pipe(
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
