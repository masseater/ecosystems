import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { recommended } from "@r_masseater/y8-rules";
import { Array as Arr, Effect, Record as Rec, pipe } from "effect";

import { lintFiles } from "./lint-files.test.fixture.ts";
import { mdlct } from "./mdlct-preset.ts";
import type { Y8Settings } from "./y8-types.ts";

/** @hime5 mdlct.test.skill-rules.settings */
const SETTINGS: Y8Settings = { extends: [recommended(), mdlct()] };

/** @hime5 mdlct.test.skill-rules.english */
const ENGLISH = "Use when a fixture needs a skill.";

/** @hime5 mdlct.test.skill-rules.japanese */
const JAPANESE = "Vite+ の設定を GitHub Actions で確かめるときに使う。";

/** @hime5 mdlct.test.skill-rules.case */
interface Case {
  readonly description: string;
  readonly body: string;
  readonly messages: readonly string[];
}

const nameOf = (index: number): string => `case-${String(index)}`;

const directoryOf = (index: number): string => `skills/${nameOf(index)}`;

const fileOf = (index: number): string => `${directoryOf(index)}/SKILL.md`;

const textOf = ({ description, body }: Case, index: number): string =>
  `---\nname: ${nameOf(index)}\ndescription: ${description}\n---\n\n# ${nameOf(index)}\n\n${body}\n`;

const filesOf = (
  cases: readonly Case[],
  entryOf: (given: Case, index: number) => readonly [string, string],
): Readonly<Record<string, string>> => pipe(cases, Arr.map(entryOf), Rec.fromEntries);

const observed = Effect.fn(function* observed(rule: string, cases: readonly Case[]) {
  const findings = yield* lintFiles(
    {
      ...filesOf(cases, (given, index) => [fileOf(index), textOf(given, index)]),
      ...filesOf(cases, (_given, index) => [`${directoryOf(index)}/usecases/a.md`, "# a\n"]),
    },
    SETTINGS,
  );
  const messagesAt = (index: number): readonly string[] =>
    pipe(
      findings,
      Arr.filter((finding) => finding.rule === rule && finding.file === fileOf(index)),
      Arr.map(({ message }) => message),
    );
  return pipe(
    cases,
    Arr.map(({ description, body }, index): Case => ({
      description,
      body,
      messages: messagesAt(index),
    })),
  );
});

const described =
  (messages: readonly string[]) =>
  (description: string): Case => ({ description, body: "Do the task.", messages });

const headed =
  (messages: readonly string[]) =>
  (heading: string): Case => ({
    description: ENGLISH,
    body: `## ${heading}\n\n- one`,
    messages,
  });

const person = (word: string): ((description: string) => Case) =>
  described([`Write the description in the third person, without "${word}"`]);

const early = (heading: string): Case =>
  headed([`${heading}: the agent decides from the description before reading the body`])(heading);

const renamed = (description: string, heading: string, name: string): Case => ({
  description,
  body: `## ${heading}\n\n- one`,
  messages: [`Name this section "${name}", in the language of the description`],
});

/** @hime5 mdlct.test.skill-rules.link */
const LINK = "[a](usecases/a.md)";

/** @hime5 mdlct.test.skill-rules.sentence-first */
const SENTENCE_FIRST = "Read one of these.\n\n- one";

/** @hime5 mdlct.test.skill-rules.list-advice */
const LIST_ADVICE =
  "put the list or table right under the heading; write when to read each item in its row";

/** @hime5 mdlct.test.skill-rules.checks */
const CHECKS: readonly {
  readonly title: string;
  readonly rule: string;
  readonly cases: readonly Case[];
}[] = [
  {
    title: "a description names no person, and a word that only holds one passes",
    rule: "skill-md/description-person",
    cases: [
      described([])("Use when a Node.js script waits on disk I/O checks."),
      described([])("Use when an app keeps files in its my-app directory."),
      described([])("Use when the README.me file is read."),
      described([])("Use when us-east-1 is down."),
      described([])("Use when text must be US English."),
      described([])("社内の私有リポジトリを読むときに使う。"),
      described([])("自宅の私設サーバーを直すときに使う。"),
      described([])("私用の端末と公私を分けるときに使う。"),
      person("you")("Use when you need a release."),
      person("You")("You can use this for a release."),
      person("I")("Use when I'm away."),
      person("I")("Use in Phase I."),
      person("me")("Tell the agent about me."),
      person("私")("私がリリースするときに使う。"),
      person("私")("リリースを私たちが行うときに使う。"),
      person("私自身")("リリースを私自身が行うときに使う。"),
      person("我々")("我々の手順を読むときに使う。"),
      person("あなた")("あなたが書くときに使う。"),
    ],
  },
  {
    title: "a heading that starts with a version is no step",
    rule: "skill-md/no-steps",
    cases: [
      headed([])("2.0 renames the settings"),
      headed([])("1.x settings that stay"),
      headed([])("24.04 is the oldest supported Ubuntu"),
      headed([])("3 ways to register a widget"),
      headed(["Move numbered steps to a use case"])("1. 名前を決める"),
      headed(["Move numbered steps to a use case"])("1.名前を決める"),
      headed(["Move numbered steps to a use case"])("1.xylophone"),
      headed(["Move numbered steps to a use case"])("1) Name it"),
      headed(["Move numbered steps to a use case"])("2．確かめる"),
      headed(["Move numbered steps to a use case"])("Step 1"),
      headed(["Move numbered steps to a use case"])("手順 2"),
    ],
  },
  {
    title: "a heading on when to use one feature of the skill passes",
    rule: "skill-md/no-when-section",
    cases: [
      headed([])("When to use `overrides` instead of `rules`"),
      headed([])("`--fix` を使うとき"),
      headed([])("When callers want a contract"),
      early("When to use"),
      early("When to use this skill"),
      early("When not to use the skill"),
      early("When to use, and when not to use it?"),
      early("When to load"),
      early("使うとき"),
      early("このスキルを使うとき"),
      early("このスキルをいつ使うか"),
      early("このスキルの使いどころ"),
      early("使用タイミング"),
    ],
  },
  {
    title: "the use case and reference sections are named in the language of the description",
    rule: "skill-md/section-names",
    cases: [
      { description: ENGLISH, body: "## Use cases\n\n- one", messages: [] },
      { description: ENGLISH, body: "## References\n\n- one", messages: [] },
      { description: JAPANESE, body: "## ユースケース\n\n- one", messages: [] },
      { description: JAPANESE, body: "## リファレンス\n\n- one", messages: [] },
      renamed(ENGLISH, "ユースケース", "Use cases"),
      renamed(ENGLISH, "リファレンス", "References"),
      renamed(JAPANESE, "Use cases", "ユースケース"),
      renamed(JAPANESE, "References", "リファレンス"),
    ],
  },
  {
    title: "a skill with use cases lists them in a section of its language",
    rule: "skill-md/usecases",
    cases: [
      { description: ENGLISH, body: `## Use cases\n\n- ${LINK}`, messages: [] },
      { description: JAPANESE, body: `## ユースケース\n\n- ${LINK}`, messages: [] },
      {
        description: ENGLISH,
        body: `Read ${LINK}.`,
        messages: ['Add the section "## Use cases"'],
      },
      {
        description: JAPANESE,
        body: `${LINK} を読む。`,
        messages: ['Add the section "## ユースケース"'],
      },
    ],
  },
  {
    title: "a list section of either language starts with its list",
    rule: "skill-md/list-first",
    cases: [
      { description: ENGLISH, body: "## References\n\n- one", messages: [] },
      { description: JAPANESE, body: "## リファレンス\n\n- one", messages: [] },
      { description: ENGLISH, body: `## Rules\n\n${SENTENCE_FIRST}`, messages: [] },
      {
        description: ENGLISH,
        body: `## Use cases\n\n${SENTENCE_FIRST}`,
        messages: [`Use cases: ${LIST_ADVICE}`],
      },
      {
        description: JAPANESE,
        body: `## ユースケース\n\n${SENTENCE_FIRST}`,
        messages: [`ユースケース: ${LIST_ADVICE}`],
      },
    ],
  },
];

layer(nodeServices)("the rules of SKILL.md", (it) => {
  it.effect.each(CHECKS)("$title", ({ rule, cases }) =>
    Effect.gen(function* checked() {
      const found = yield* observed(rule, cases);

      expect(found).toStrictEqual(cases);
    }),
  );
});
