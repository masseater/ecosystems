import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { lint } from "@r_masseater/y8";
import type { Diagnostic, Y8Config, Y8Error } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8/presets";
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
import type { PlatformError } from "effect/PlatformError";
import { afterAll, expect, test } from "vite-plus/test";

import { mdlct } from "./mdlct-preset.ts";

/**
 * Runtime with the Node file system and path services that the lint fixtures run on.
 * @hime5 mdlct.test.mdlct-preset.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * y8 config combining the recommended preset with mdlct, set up with the sections an agents file
 * and a skill must have.
 * @hime5 mdlct.test.mdlct-preset.recommended
 */
const RECOMMENDED: Y8Config = {
  cache: false,
  extends: [
    recommended(),
    mdlct({
      agents: {
        sections: [["Tech stack"], ["Commands"], ["Rules"]],
        commands: ["Commands"],
        stack: ["Tech stack"],
      },
      skills: { purpose: ["Purpose"], skillNames: { index: "index" } },
    }),
  ],
};

/**
 * Writes the given files into a temporary repository and lints its Markdown with the given config.
 */
const lintRepository = (
  files: Readonly<Record<string, string>>,
  config: Y8Config = RECOMMENDED,
): Effect.Effect<
  readonly Diagnostic[],
  Y8Error | PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* fixture() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped();
    for (const [name, text] of Rec.toEntries(files)) {
      yield* fileSystem.makeDirectory(path.dirname(path.join(root, name)), { recursive: true });
      yield* fileSystem.writeFileString(path.join(root, name), text);
    }
    const markdown = pipe(Rec.keys(files), Arr.filter(Str.endsWith(".md")));
    return yield* lint({
      root,
      files: markdown,
      projectFiles: Rec.keys(files),
      config,
    });
  }).pipe(Effect.scoped);

/** Lists each error-level finding as its path and rule. */
const errorsOf = (diagnostics: readonly Diagnostic[]): readonly string[] =>
  pipe(
    diagnostics,
    Arr.filter(({ severity }) => severity === "error"),
    Arr.map(({ path, rule }) => `${path} ${rule}`),
  );

/**
 * package.json of a published demo package that ships only dist.
 * @hime5 mdlct.test.mdlct-preset.package
 */
const PACKAGE = `{ "name": "@scope/demo", "files": ["dist"] }`;

/**
 * README that satisfies the preset: title, one-line summary, install command and a note on the
 * shipped skills.
 * @hime5 mdlct.test.mdlct-preset.readme
 */
const README =
  "# @scope/demo\n\nDemo does one thing.\n\n```sh\nnpm i @scope/demo\n```\n\nThe package ships agent skills for coding agents.\n";

/**
 * Root agents file with the required stack, commands and rules sections.
 * @hime5 mdlct.test.mdlct-preset.root-agents
 */
const ROOT_AGENTS =
  "# demo\n\nDemo repository.\n\n## Tech stack\n\nTypeScript.\n\n## Commands\n\n```sh\nvp check\n```\n\n## Rules\n\n- Keep it short.\n";

/**
 * Skill file with valid frontmatter and a Purpose section.
 * @hime5 mdlct.test.mdlct-preset.skill
 */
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

/**
 * Repository whose README, agents files and skills each break the rules for their kind of file.
 * @hime5 mdlct.test.mdlct-preset.failing
 */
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
      "AGENTS.md markdownlint/MD041",
      "AGENTS.md agents-md/title",
      "AGENTS.md agents-md/sections",
      "AGENTS.md agents-md/skill-owned",
      "README.md readme/summary",
      "README.md readme/usage",
      "README.md readme/agent-skills",
      "README.md readme/title",
      "README.md readme/no-feature-list",
      "README.md readme/no-unshipped-links",
      "README.md docs/link-target-exists",
      "pkg/AGENTS.md agents-md/workspace-shape",
      "pkg/AGENTS.md agents-md/no-skill-names",
      "pkg/AGENTS.md agents-md/code-paths-exist",
      "pkg/AGENTS.md agents-md/english",
      "skills/demo/SKILL.md mdlct/frontmatter",
      "skills/demo/SKILL.md skill-md/title",
      "skills/demo/SKILL.md skill-md/purpose-first",
      "skills/demo/SKILL.md skill-md/description-person",
      "skills/demo/SKILL.md agnix/AS-004",
      "skills/demo/SKILL.md agnix/AS-017",
      "skills/demo/SKILL.md skill-md/no-when-section",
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

/**
 * Very long Japanese sentence on one line, checking that line length is not reported.
 * @hime5 mdlct.test.mdlct-preset.one-sentence-line
 */
const ONE_SENTENCE_LINE =
  "この文は日本語を 1 文 1 行で書くリポジトリの段落を表し、80 桁を大きく超えても折り返さずに 1 行のまま書き切ることを、プリセットが行の長さの規則で咎めないことを確かめるためにある。";

/**
 * Long English sentence on one line, checking that agents files may keep one sentence per line past
 * eighty columns.
 * @hime5 mdlct.test.mdlct-preset.english-line
 */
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

/**
 * Finding expected when a skill's use case or reference section opens with prose before its list.
 * @hime5 mdlct.test.mdlct-preset.list-first
 */
const LIST_FIRST = "skills/demo/SKILL.md skill-md/list-first";

/** Builds a valid skill document with one extra section appended. */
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
