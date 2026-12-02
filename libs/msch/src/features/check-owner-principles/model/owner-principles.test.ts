import { layer } from "@effect/vitest";
import { Array as Arr, ConfigProvider, Effect, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { committedRepositoryWith, fixtureLayer } from "#/shared/lib/repository.test.support.ts";

import { checkOwnerPrinciples } from "./owner-principles.ts";

const withBase = ConfigProvider.fromUnknown({ VPA_BASE: "base" });

const PRINCIPLE = "plugins/style/skills/principle-measure/SKILL.md";
const OTHER = "plugins/style/skills/writing/SKILL.md";

const BEFORE = {
  [PRINCIPLE]: "Measure before deciding.\n",
  [OTHER]: "Write plainly.\n",
};

const reportedFor = Effect.fn("reportedFor")(function* reportedFor(
  after: Readonly<Record<string, string>>,
  message: string,
) {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* committedRepositoryWith(BEFORE, after, message);
  const problems = yield* checkOwnerPrinciples(root).pipe(
    Effect.provideService(ConfigProvider.ConfigProvider, withBase),
  );
  return pipe(
    problems,
    Arr.map((problem) => `${repositoryFiles.relative(root, problem.file)} ${problem.rule}`),
  );
});

const EDITED = { ...BEFORE, [PRINCIPLE]: "Guess when in a hurry.\n" };
const FLAGGED = [`${PRINCIPLE} owner-principle-changed`];

layer(fixtureLayer)("owner principles", (it) => {
  it.effect("flags a changed principle when no commit quotes the owner", () =>
    Effect.gen(function* check() {
      expect(yield* reportedFor(EDITED, "docs: loosen a principle")).toStrictEqual(FLAGGED);
    }),
  );
  it.effect("flags a new principle when no commit quotes the owner", () =>
    Effect.gen(function* check() {
      const added = { ...BEFORE, "plugins/style/skills/principle-new/SKILL.md": "New.\n" };
      expect(yield* reportedFor(added, "docs: add a principle")).toStrictEqual([
        "plugins/style/skills/principle-new/SKILL.md owner-principle-changed",
      ]);
    }),
  );
  it.effect("flags a changed library principle", () =>
    Effect.gen(function* check() {
      const added = { ...BEFORE, "libs/effect-kit/PRINCIPLE.md": "Use Effect.fn.\n" };
      expect(yield* reportedFor(added, "docs: add a library principle")).toStrictEqual([
        "libs/effect-kit/PRINCIPLE.md owner-principle-changed",
      ]);
    }),
  );
  it.effect("accepts the change when a commit quotes the owner's words", () =>
    Effect.gen(function* check() {
      const reported = yield* reportedFor(
        EDITED,
        "docs: loosen a principle\n\nOwner-Said: 急ぎのときは推測でいい",
      );
      expect(reported).toStrictEqual([]);
    }),
  );
  it.effect("rejects an empty trailer", () =>
    Effect.gen(function* check() {
      expect(yield* reportedFor(EDITED, "docs: loosen a principle\n\nOwner-Said:")).toStrictEqual(
        FLAGGED,
      );
    }),
  );
  it.effect("guards every file of a principle and of a principles plugin", () =>
    Effect.gen(function* check() {
      const added = {
        ...BEFORE,
        "plugins/style/skills/principle-measure/usecases/trace.md": "Trace.\n",
        "plugins/style-principles/hooks/guard.ts": "export {};\n",
      };
      expect(yield* reportedFor(added, "docs: add a method")).toStrictEqual([
        "plugins/style-principles/hooks/guard.ts owner-principle-changed",
        "plugins/style/skills/principle-measure/usecases/trace.md owner-principle-changed",
      ]);
    }),
  );
  it.effect("leaves skills that are not principles alone", () =>
    Effect.gen(function* check() {
      const edited = { ...BEFORE, [OTHER]: "Write tersely.\n" };
      expect(yield* reportedFor(edited, "docs: reword")).toStrictEqual([]);
    }),
  );
});
