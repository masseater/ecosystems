import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintMessage, TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, pipe } from "effect";
import type { createLinter } from "textlint";
import { loadBuiltinPlugins } from "textlint/lib/src/loader/TextlintrcLoader.js";

/** @hime5 textlint-rule-preset-ja.test.lint-markdown.file */
const FILE = "doc.md";

/** @hime5 textlint-rule-preset-ja.test.lint-markdown.plugins */
const plugins = Effect.promise(loadBuiltinPlugins).pipe(
  Effect.map((builtIn) => builtIn.toKernelOptions().plugins ?? []),
);

export const readingsFrom =
  <Reading>(
    create: typeof createLinter,
    rule: TextlintRuleModule,
    read: (message: TextlintMessage) => Reading,
  ) =>
  (text: string): Promise<readonly Reading[]> =>
    plugins.pipe(
      Effect.map((loaded) =>
        create({
          descriptor: new TextlintKernelDescriptor({
            rules: [{ ruleId: "rule", rule, options: true }],
            filterRules: [],
            plugins: loaded,
          }),
        }),
      ),
      Effect.flatMap((linter) => Effect.promise(() => linter.lintText(text, FILE))),
      Effect.map(({ messages }) => pipe(messages, Arr.map(read))),
      Effect.runPromise,
    );
