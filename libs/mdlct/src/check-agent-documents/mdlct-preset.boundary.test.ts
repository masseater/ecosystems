import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { checkRepository } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8-rules";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, expect, test } from "vite-plus/test";

import { mdlct } from "./mdlct-preset.ts";
import type { Y8Settings } from "./y8-types.ts";

/** @hime5 mdlct.test.mdlct-preset.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 mdlct.test.mdlct-preset.recommended */
const RECOMMENDED: ReturnType<typeof mdlct> = {
  extends: [
    recommended(),
    mdlct({
      agents: {
        sections: [["Tech stack"], ["Commands"], ["Rules"]],
        commands: ["Commands"],
        stack: ["Tech stack"],
      },
      skills: { skillNames: { index: "index" } },
    }),
  ],
};

const writeFiles = Effect.fn(function* writeFiles(
  root: string,
  files: Readonly<Record<string, string>>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const [name, text] of Rec.toEntries(files)) {
    const file = path.join(root, name);
    yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
    yield* fileSystem.writeFileString(file, text);
  }
});

const lintFiles = Effect.fn(function* lintFiles(
  files: Readonly<Record<string, string>>,
  settings: Y8Settings,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* spawner.exitCode(ChildProcess.make("git", ["init", "-q"], { cwd: root }));
  yield* writeFiles(root, files);
  const { findings } = yield* checkRepository({
    key: "y8",
    root,
    configFiles: [],
    settings,
    arguments: [],
  });
  return findings;
}, Effect.scoped);

const lintRepository = (
  files: Readonly<Record<string, string>>,
  config: ReturnType<typeof mdlct> = RECOMMENDED,
): ReturnType<typeof lintFiles> => lintFiles(files, config);

const errorsOf = (diagnostics: Effect.Success<ReturnType<typeof lintFiles>>): readonly string[] =>
  pipe(
    diagnostics,
    Arr.map(({ file, rule }) => `${file} ${rule}`),
    Arr.sortBy(Str.Order),
  );

/** @hime5 mdlct.test.mdlct-preset.package */
const PACKAGE = `{ "name": "@scope/demo", "files": ["dist"] }`;

/** @hime5 mdlct.test.mdlct-preset.readme */
const README =
  "# @scope/demo\n\nDemo does one thing.\n\n```sh\nnpm i @scope/demo\n```\n\nThe package ships agent skills for coding agents.\n";

/** @hime5 mdlct.test.mdlct-preset.root-agents */
const ROOT_AGENTS =
  "# demo\n\nDemo repository.\n\n## Tech stack\n\nTypeScript.\n\n## Commands\n\n```sh\nvp check\n```\n\n## Rules\n\n- Keep it short.\n";

/** @hime5 mdlct.test.mdlct-preset.skill */
const SKILL =
  "---\nname: demo\ndescription: Demonstrates the preset.\n---\n\n# demo\n\n## Purpose\n\nShow the shape.\n";

test("documents that follow the preset pass", () =>
  Effect.gen(function* passing() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": README,
      "AGENTS.md": ROOT_AGENTS,
      "skills/demo/SKILL.md": SKILL,
      "dist/index.js": "",
    });

    expect(errorsOf(diagnostics)).toStrictEqual([]);
  }).pipe(services.runPromise));

/** @hime5 mdlct.test.mdlct-preset.failing */
const FAILING: Readonly<Record<string, string>> = {
  "package.json": PACKAGE,
  "README.md":
    "# demo\n\nOne. Two. Three.\n\n## Features\n\n[guide](docs/guide.md)\n\n[missing](nothing.md)\n",
  "docs/guide.md": "# Guide\n",
  "AGENTS.md": "Plain text with no title.\n\n## Testing\n\nRun tests.\n",
  "pkg/AGENTS.md":
    "# pkg\n\nThe pkg workspace.\n\n## Notes\n\nUse the `other-skill` skill. Edit `src/gone.ts`.\n\nテストを書く。\n",
  "pkg/src/index.ts": "",
  "skills/demo/SKILL.md":
    "---\nname: Demo\ndescription: I help you.\n---\n\n# demo\n\n## When to use\n\nAlways.\n",
  "skills/other-skill/SKILL.md":
    "---\nname: other-skill\ndescription: Another skill.\n---\n\n# other-skill\n\n## Purpose\n\nAnother.\n",
};

test("each file kind gets its own rules", () =>
  Effect.gen(function* failing() {
    const diagnostics = yield* lintRepository(FAILING);

    expect(errorsOf(diagnostics)).toStrictEqual([
      "AGENTS.md agents-md/sections",
      "AGENTS.md agents-md/skill-owned",
      "AGENTS.md agents-md/title",
      "AGENTS.md markdownlint/MD041",
      "README.md docs/link-target-exists",
      "README.md readme/agent-skills",
      "README.md readme/no-feature-list",
      "README.md readme/no-unshipped-links",
      "README.md readme/summary",
      "README.md readme/title",
      "README.md readme/usage",
      "pkg/AGENTS.md agents-md/code-paths-exist",
      "pkg/AGENTS.md agents-md/english",
      "pkg/AGENTS.md agents-md/no-skill-names",
      "pkg/AGENTS.md agents-md/workspace-shape",
      "skills/demo/SKILL.md agnix/AS-004",
      "skills/demo/SKILL.md agnix/AS-017",
      "skills/demo/SKILL.md mdlct/frontmatter",
      "skills/demo/SKILL.md skill-md/description-person",
      "skills/demo/SKILL.md skill-md/no-when-section",
      "skills/demo/SKILL.md skill-md/title",
    ]);
  }).pipe(services.runPromise));

test("a skill links another skill through a skill: link", () =>
  Effect.gen(function* linked() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": README,
      "AGENTS.md": ROOT_AGENTS,
      "skills/demo/SKILL.md": `${SKILL}\n## 前提\n\n- <skill:@scope/demo#other-skill>\n`,
      "skills/other-skill/SKILL.md":
        "---\nname: other-skill\ndescription: Another skill.\n---\n\n# other-skill\n\n## Purpose\n\nAnother.\n",
      "dist/index.js": "",
    });

    expect(errorsOf(diagnostics)).toStrictEqual([]);
  }).pipe(services.runPromise));

test("the files a skill bundles name other skills only through skill: links", () =>
  Effect.gen(function* bundled() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": README,
      "AGENTS.md": ROOT_AGENTS,
      "skills/demo/SKILL.md": `${SKILL}\nRead [the steps](usecases/steps.md).\n`,
      "skills/demo/usecases/steps.md":
        "# Steps\n\nLoad the `other-skill` skill, then <skill:@scope/demo#other-skill>.\n",
      "skills/other-skill/SKILL.md":
        "---\nname: other-skill\ndescription: Another skill.\n---\n\n# other-skill\n\n## Purpose\n\nRead [the notes](references/notes.md).\n",
      "skills/other-skill/references/notes.md": "# Notes\n\nThe other-skill skill reads this.\n",
      "dist/index.js": "",
    });

    const named = pipe(errorsOf(diagnostics), Arr.filter(Str.includes("no-skill-names")));

    expect(named).toStrictEqual(["skills/demo/usecases/steps.md skill-md/no-skill-names"]);
  }).pipe(services.runPromise));

test("a document names its own skill, also below another directory named skills", () =>
  Effect.gen(function* nested() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": README,
      "AGENTS.md": ROOT_AGENTS,
      "skills/pack/package.json": `{ "name": "pack" }`,
      "skills/pack/skills/other-skill/SKILL.md":
        "---\nname: other-skill\ndescription: Another skill.\n---\n\n# other-skill\n\n## Purpose\n\nRead [the notes](references/notes.md).\n",
      "skills/pack/skills/other-skill/references/notes.md":
        "# Notes\n\nThe other-skill skill reads this.\n",
      "dist/index.js": "",
    });

    expect(errorsOf(diagnostics)).toStrictEqual([]);
  }).pipe(services.runPromise));

test("a skill may reach its references through a chain of links", () =>
  Effect.gen(function* chained() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": README,
      "AGENTS.md": ROOT_AGENTS,
      "skills/demo/SKILL.md": `${SKILL}\nRead [the steps](references/steps.md).\n`,
      "skills/demo/references/steps.md": "# Steps\n\nRead [the means](means.md).\n",
      "skills/demo/references/means.md": "# Means\n\nRead [the tools](tools.md).\n",
      "skills/demo/references/tools.md": "# Tools\n\nUse a shell.\n",
      "dist/index.js": "",
    });

    expect(
      pipe(
        diagnostics,
        Arr.filter(({ rule }) => rule === "agnix/AS-013"),
      ),
    ).toStrictEqual([]);
  }).pipe(services.runPromise));

test("skills and agent instructions carry no wording that expires", () =>
  Effect.gen(function* dated() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": `${README}\nReleased 2026-12-01.\n`,
      "AGENTS.md": `${ROOT_AGENTS}- Use tabs. (owner, 2026-12-01)\n`,
      "skills/demo/SKILL.md": `${SKILL}\nChecked (2026-11-28).\n`,
      "skills/demo/references/facts.md":
        "# Facts\n\n| Item | Value |\n| --- | --- |\n| Release | 2026-09-14 |\n",
      "skills/demo/usecases/run.md": "# Run\n\nRun `vp check` as written in `2026-01-01.log`.\n",
      "skills/demo/usecases/wait.md": "# Wait\n\nThis is slow as of now.\n",
      "docs/notes.md": "# Notes\n\nWritten 2026-12-01.\n",
      "dist/index.js": "",
    });
    const expiring = Str.includes("no-time-sensitive");

    expect(pipe(errorsOf(diagnostics), Arr.filter(expiring))).toStrictEqual([
      "AGENTS.md agents-md/no-time-sensitive",
      "skills/demo/SKILL.md skill-md/no-time-sensitive",
      "skills/demo/references/facts.md skill-md/no-time-sensitive",
      "skills/demo/usecases/wait.md skill-md/no-time-sensitive",
    ]);
  }).pipe(services.runPromise));

/** @hime5 mdlct.test.mdlct-preset.one-sentence-line */
const ONE_SENTENCE_LINE =
  "この文は日本語を 1 文 1 行で書くリポジトリの段落を表し、80 桁を大きく超えても折り返さずに 1 行のまま書き切ることを、プリセットが行の長さの規則で咎めないことを確かめるためにある。";

/** @hime5 mdlct.test.mdlct-preset.english-line */
const ENGLISH_LINE =
  "Write each sentence on its own line and never wrap it at eighty columns, because a wrapped sentence splits across lines and every later edit reflows the whole paragraph into a noisy diff.";

test("a long line is not reported, because documents keep one sentence per line", () =>
  Effect.gen(function* longLine() {
    const diagnostics = yield* lintRepository({
      "package.json": PACKAGE,
      "README.md": `${README}\n${ONE_SENTENCE_LINE}\n`,
      "AGENTS.md": `${ROOT_AGENTS}- ${ENGLISH_LINE}\n`,
      "dist/index.js": "",
    });

    expect(errorsOf(diagnostics)).toStrictEqual([]);
  }).pipe(services.runPromise));

/** @hime5 mdlct.test.mdlct-preset.list-first */
const LIST_FIRST = "skills/demo/SKILL.md skill-md/list-first";

const skillWith = (section: string): string =>
  `---\nname: demo\ndescription: Does a thing.\n---\n\n# demo\n\n## Purpose\n\nWhy.\n\n${section}\n`;

test.each([
  { section: "## Use cases\n\n- [a](usecases/a.md) when a happens", expected: [] },
  {
    section: "## References\n\n| File | When |\n| --- | --- |\n| [a](references/a.md) | a |",
    expected: [],
  },
  { section: "## Use cases\n\nRead one of these:\n\n- [a](usecases/a.md)", expected: [LIST_FIRST] },
  { section: "## References\n\nRead one of these.", expected: [LIST_FIRST] },
  { section: "## Rules\n\nWrite a sentence here.", expected: [] },
])("a list section starts with its list: $section", ({ section, expected }) =>
  Effect.gen(function* listFirst() {
    const diagnostics = yield* lintRepository({
      "skills/demo/SKILL.md": skillWith(section),
      "skills/demo/usecases/a.md": "# a\n",
      "skills/demo/references/a.md": "# a\n",
    });

    expect(
      pipe(
        errorsOf(diagnostics),
        Arr.filter((line) => line === LIST_FIRST),
      ),
    ).toStrictEqual(expected);
  }).pipe(services.runPromise),
);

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

test.each(CHECKS)("$title", ({ rule, cases }) =>
  Effect.gen(function* checked() {
    const found = yield* observed(rule, cases);

    expect(found).toStrictEqual(cases);
  }).pipe(services.runPromise),
);
