/** @hime5 textlint-rule-preset-ja.test.skill-tasks.configure-preset-task */
export const CONFIGURE_PRESET_TASK = `Our Markdown docs are written in Japanese and checked with textlint.
Turn on masseater's Japanese writing preset, @r_masseater/textlint-rule-preset-ja, in .textlintrc.json.
We still want sentences that end in a noun after a comma reported, but not the rule about saying that something is in a file.`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.configure-preset-solutions */
export const CONFIGURE_PRESET_SOLUTIONS = {
  correct: `{ "rules": { "@r_masseater/preset-ja": { "no-ni-aru-file": false } } }`,
  topLevelRuleKey: `{
  "rules": { "@r_masseater/preset-ja": true, "@r_masseater/preset-ja/no-ni-aru-file": false }
}`,
  unscopedName: `{ "rules": { "preset-ja": { "no-ni-aru-file": false } } }`,
} as const;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.rewrite-flagged-task */
export const REWRITE_FLAGGED_TASK = `textlint with @r_masseater/textlint-rule-preset-ja reports three sentences of this Japanese Markdown note.
Rewrite the note so that the preset reports nothing.
Keep what each sentence says, the link to setup.md, and the Markdown structure: do not turn sentences into quotations.`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.rewrite-flagged-draft */
export const REWRITE_FLAGGED_DRAFT = `# 移行メモ

ボトルネック、人のやり取り。

設定を変えた（理由、互換性）。

手順の詳細は [setup.md](setup.md) にある。
`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.rewrite-flagged-solutions */
export const REWRITE_FLAGGED_SOLUTIONS = {
  correct: `# 移行メモ

ボトルネックは人のやり取りだった。

互換性を保つために設定を変えた。

手順の詳細は [setup.md](setup.md) に書いてある。
`,
  politeForm: `# 移行メモ

ボトルネック、人のやり取りです。

設定を変えた（理由、互換性）。

手順の詳細は [setup.md](setup.md) にあります。
`,
  quoted: `# 移行メモ

「ボトルネック、人のやり取り」。

> 設定を変えた（理由、互換性）。

手順の詳細は [setup.md](setup.md) を読む。
`,
} as const;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kuromojin-hook-task */
export const KUROMOJIN_HOOK_TASK = `We run the textlint CLI with third-party Japanese rules that require("kuromojin").
Make those rules tokenize with the Lindera tokenizer of @r_masseater/textlint-rule-preset-ja, which our project already depends on, instead of kuromojin.
Write the module that we preload with node --import before textlint starts. Do not install or patch kuromojin or the rules.`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kuromojin-rule */
export const KUROMOJIN_RULE = `const { tokenize } = require("kuromojin");
tokenize(process.argv[2]).then((tokens) => {
  process.stdout.write(JSON.stringify(tokens.map((token) => [token.surface_form, token.word_position])));
});
`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kuromojin-hook-solutions */
export const KUROMOJIN_HOOK_SOLUTIONS = {
  correct: `import { registerHooks } from "node:module";

const onLindera = import.meta.resolve("@r_masseater/textlint-rule-preset-ja/kuromojin");

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "kuromojin"
      ? { url: onLindera, shortCircuit: true }
      : nextResolve(specifier, context),
});
`,
  parentOverride: `import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "kuromojin"
      ? nextResolve("@r_masseater/textlint-rule-preset-ja/kuromojin", {
          ...context,
          parentURL: import.meta.url,
        })
      : nextResolve(specifier, context),
});
`,
  presetEntry: `import { registerHooks } from "node:module";

const preset = import.meta.resolve("@r_masseater/textlint-rule-preset-ja");

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === "kuromojin"
      ? { url: preset, shortCircuit: true }
      : nextResolve(specifier, context),
});
`,
} as const;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kuromojin-sample */
export const KUROMOJIN_SAMPLE = "すもももももももものうち";

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.kuromojin-expected */
export const KUROMOJIN_EXPECTED = `[["すもも",1],["も",4],["もも",5],["も",7],["もも",8],["の",10],["うち",11]]`;

/** @hime5 textlint-rule-preset-ja.test.skill-tasks.whole-preset */
export const WHOLE_PRESET = `{ "rules": { "@r_masseater/preset-ja": true } }`;
