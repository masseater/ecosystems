import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintMessage } from "@textlint/types";
import { Array as Arr, Effect, pipe } from "effect";
import { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";
import { describe, expect, test } from "vite-plus/test";

import { noNiAruFile } from "./no-ni-aru-file.ts";

/**
 * File name the text is linted as, so textlint parses it as Markdown.
 * @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.markdown
 */
const MARKDOWN = "doc.md";

/**
 * Line where the flagged sentence sits after a first paragraph and a blank line.
 * @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.second-paragraph-line
 */
const SECOND_PARAGRAPH_LINE = 3;

/**
 * Textlint instance with the built-in Markdown plugin and only the file-location phrasing rule
 * enabled.
 * @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.linter
 */
const linter = Effect.map(Effect.promise(loadBuiltinPlugins), (builtIn) =>
  createLinter({
    descriptor: new TextlintKernelDescriptor({
      rules: [{ ruleId: "no-ni-aru-file", rule: noNiAruFile, options: true }],
      filterRules: [],
      plugins: builtIn.toKernelOptions().plugins ?? [],
    }),
  }),
);

/** Lints a Markdown text and returns the messages textlint reports. */
const messagesOf = (text: string): Effect.Effect<readonly TextlintMessage[]> =>
  linter.pipe(
    Effect.flatMap((loaded) => Effect.promise(() => loaded.lintText(text, MARKDOWN))),
    Effect.map((result) => result.messages),
  );

/** Runs an effect and applies the assertion to its result, giving a promise for the test runner. */
const check = <Value>(found: Effect.Effect<Value>, assert: (value: Value) => void): Promise<void> =>
  Effect.runPromise(found.pipe(Effect.map(assert)));

/** Lints a Markdown text and returns only the message texts. */
const textsOf = (text: string): Effect.Effect<readonly string[]> =>
  messagesOf(text).pipe(
    Effect.map((messages) =>
      pipe(
        messages,
        Arr.map((message) => message.message),
      ),
    ),
  );

/**
 * Sentences that say a topic is found in a file or link with にある, which should be rewritten.
 * @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.flagged
 */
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
] as const;

/**
 * Sentences that use にある for a real place, a URL, a definition or code, or that say it another way,
 * which pass.
 * @hime5 textlint-rule-preset-ja.test.no-ni-aru-file.allowed
 */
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
] as const;

describe("no-ni-aru-file", () => {
  test.each(FLAGGED)("flags %j", (text) =>
    check(textsOf(text), (messages) => {
      expect(messages).toStrictEqual([expect.stringContaining("にある")]);
    }),
  );

  test.each(ALLOWED)("leaves %j alone", (text) =>
    check(textsOf(text), (messages) => {
      expect(messages).toStrictEqual([]);
    }),
  );

  test("suggests a natural phrasing", () =>
    check(textsOf("詳細は [foo.md](foo.md) にある。\n"), (messages) => {
      expect(messages).toStrictEqual([expect.stringContaining("に書いてある")]);
    }));

  test("reports the line of the sentence", () =>
    check(messagesOf("最初の文はここで終わる。\n\n詳細は foo.md にある。\n"), (messages) => {
      expect(
        pipe(
          messages,
          Arr.map((message) => message.loc.start.line),
        ),
      ).toStrictEqual([SECOND_PARAGRAPH_LINE]);
    }));
});
