import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { recommended } from "@r_masseater/y8-rules";
import {
  Array as Arr,
  Effect,
  Option,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { expect } from "vite-plus/test";

import { mdlct } from "#/check-agent-documents/index.ts";
import { lintFiles } from "#/lint-repository.ts";
import { readSkillDocument } from "#/skill/index.ts";

import { intentSkillText } from "./intent-skill.ts";
import {
  AGENTS_CORRECT,
  AGENTS_SECTIONED,
  AGENTS_START,
  SKILL_CORRECT,
  SKILL_HAND_WRITTEN_INTENT,
  SKILL_RELATIVE_PREREQUISITE,
  SKILL_START,
} from "./write-agent-skills.test.fixture.ts";
import type { Files } from "./write-agent-skills.test.fixture.ts";

/** @hime5 mdlct.test.skill-tasks.skill-config */
const SKILL_CONFIG: ReturnType<typeof mdlct> = { extends: [recommended(), mdlct()] };

/** @hime5 mdlct.test.skill-tasks.agents-config */
const AGENTS_CONFIG: ReturnType<typeof mdlct> = {
  extends: [
    recommended(),
    mdlct({ agents: { sections: [["Tech stack"], ["Commands"], ["Rules"]] } }),
  ],
};

/** @hime5 mdlct.test.skill-tasks.new-skill */
const NEW_SKILL = "skills/configure-widgets/SKILL.md";

/** @hime5 mdlct.test.skill-tasks.root-agents */
const ROOT_AGENTS = "AGENTS.md";

/** @hime5 mdlct.test.skill-tasks.workspace-agents */
const WORKSPACE_AGENTS = "packages/widgets/AGENTS.md";

/** @hime5 mdlct.test.skill-tasks.packed-schema */
const Packed = Schema.Struct({
  requires: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  sources: Schema.String.pipe(Schema.Array, Schema.optionalKey),
});

/** @hime5 mdlct.test.skill-tasks.expectation */
interface Expectation {
  readonly holds: boolean;
  readonly problem: string;
}

const failedOf = (expectations: readonly Expectation[]): readonly string[] =>
  pipe(
    expectations,
    Arr.filter(({ holds }) => !holds),
    Arr.map(({ problem }) => problem),
  );

const errorsIn =
  (inScope: (path: string) => boolean) =>
  (diagnostics: Effect.Success<ReturnType<typeof lintFiles>>): readonly string[] =>
    pipe(
      diagnostics,
      Arr.filter(({ file }) => inScope(file)),
      Arr.map(({ file, rule }) => `${file} ${rule}`),
      Arr.sortBy(Str.Order),
    );

const packedOf = (text: string): typeof Packed.Type =>
  pipe(
    readSkillDocument(
      intentSkillText({ text, file: NEW_SKILL, library: "@acme/widgets", version: "1.4.0" }),
    ).frontmatter,
    Option.flatMap(Result.getSuccess),
    Option.flatMap(Schema.decodeUnknownOption(Packed)),
    Option.getOrElse((): typeof Packed.Type => ({})),
  );

const packedProblems = (text: string): readonly string[] => {
  const packed = packedOf(text);
  return failedOf([
    {
      holds: Arr.contains(packed.requires ?? [], "install-widgets"),
      problem: "packed requires lacks install-widgets",
    },
    {
      holds: Arr.contains(packed.sources ?? [], "src/registry.ts"),
      problem: "packed sources lack src/registry.ts",
    },
  ]);
};

const gradeSkill = Effect.fn(function* gradeSkill(solution: Files) {
  const files = { ...SKILL_START, ...solution };
  const diagnostics = yield* lintFiles(files, SKILL_CONFIG);
  const packed = Option.match(Rec.get(files, NEW_SKILL), {
    onNone: () => [`${NEW_SKILL} is missing`],
    onSome: packedProblems,
  });
  return [...errorsIn(Str.startsWith("skills/"))(diagnostics), ...packed];
});

const isAgents = (path: string): boolean =>
  path === ROOT_AGENTS || Str.endsWith(`/${ROOT_AGENTS}`)(path);

const gradeAgents = Effect.fn(function* gradeAgents(solution: Files) {
  const files = { ...AGENTS_START, ...solution };
  const diagnostics = yield* lintFiles(files, AGENTS_CONFIG);
  const expectations = failedOf([
    { holds: Rec.has(files, ROOT_AGENTS), problem: `${ROOT_AGENTS} is missing` },
    { holds: Rec.has(files, WORKSPACE_AGENTS), problem: `${WORKSPACE_AGENTS} is missing` },
    {
      holds: Option.exists(Rec.get(files, WORKSPACE_AGENTS), Str.includes("insertion order")),
      problem: `${WORKSPACE_AGENTS} does not state the insertion order rule`,
    },
  ]);
  return [...errorsIn(isAgents)(diagnostics), ...expectations];
});

layer(nodeServices)("skill task: write-agent-skills", (it) => {
  it.effect("the correct skill passes the dialect and packs its relations", () =>
    Effect.gen(function* correct() {
      const problems = yield* gradeSkill(SKILL_CORRECT);

      expect(problems).toStrictEqual([]);
    }),
  );

  it.effect("hand-written Intent fields and a named prerequisite fail", () =>
    Effect.gen(function* handWritten() {
      const problems = yield* gradeSkill(SKILL_HAND_WRITTEN_INTENT);

      expect(problems).toStrictEqual([
        `${NEW_SKILL} mdlct/frontmatter`,
        `${NEW_SKILL} mdlct/heading-form`,
        `${NEW_SKILL} mdlct/unarchived-url`,
        `${NEW_SKILL} mdlct/unpinned-url`,
        `${NEW_SKILL} skill-md/no-skill-names`,
        "skills/configure-widgets/references/lazy-widgets.md mdlct/document-frontmatter",
        "packed requires lacks install-widgets",
      ]);
    }),
  );

  it.effect("a prerequisite linked by path fails and packs no requires", () =>
    Effect.gen(function* relative() {
      const problems = yield* gradeSkill(SKILL_RELATIVE_PREREQUISITE);

      expect(problems).toStrictEqual([
        `${NEW_SKILL} mdlct/empty-prerequisites`,
        "packed requires lacks install-widgets",
      ]);
    }),
  );
});

layer(nodeServices)("skill task: write-agents-md", (it) => {
  it.effect("the correct root and workspace files pass", () =>
    Effect.gen(function* correct() {
      const problems = yield* gradeAgents(AGENTS_CORRECT);

      expect(problems).toStrictEqual([]);
    }),
  );

  it.effect("sections in a workspace file and a repository map fail", () =>
    Effect.gen(function* sectioned() {
      const problems = yield* gradeAgents(AGENTS_SECTIONED);

      expect(problems).toStrictEqual([
        `${ROOT_AGENTS} agents-md/no-structure`,
        `${ROOT_AGENTS} agents-md/no-structure`,
        `${ROOT_AGENTS} agents-md/sections`,
        `${ROOT_AGENTS} agents-md/stack-sentence`,
        `${WORKSPACE_AGENTS} agents-md/workspace-shape`,
      ]);
    }),
  );
});
