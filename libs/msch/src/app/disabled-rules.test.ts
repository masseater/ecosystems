import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Layer, pipe } from "effect";
import { expect } from "vite-plus/test";

import { sortProblems } from "#/shared/lib/problem.ts";
import { RepositoryFiles, nodeServicesLayer } from "#/shared/lib/repository-files.ts";
import {
  FixtureFiles,
  fixtureLayer,
  gitRepositoryWith,
} from "#/shared/lib/repository.test.support.ts";

import { checkDisabledRules } from "./disabled-rules.ts";

const PACKAGE_ROOT = "../..";
const LINKED = ["vite-plus", "effect"];

const configExporting = (
  value: string,
): string => `import { repositoryConfig } from "@r_masseater/msch/config";
import { workspaceSettings } from "@r_masseater/msch/workspace-settings";

const workspace = await workspaceSettings({ root: import.meta.dirname, ruleSets: {}, dependencySets: {} });
const built = repositoryConfig({ workspace });

export default ${value};
`;

const linkPackages = Effect.fn("linkPackages")(function* linkPackages(root: string) {
  const fixtures = yield* FixtureFiles;
  const repositoryFiles = yield* RepositoryFiles;
  const msch = repositoryFiles.join(import.meta.dirname, PACKAGE_ROOT);
  yield* fixtures.symlink(msch, repositoryFiles.join(root, "node_modules/@r_masseater/msch"));
  yield* Effect.forEach(
    LINKED,
    (name) =>
      fixtures.symlink(
        repositoryFiles.join(msch, "node_modules", name),
        repositoryFiles.join(root, "node_modules", name),
      ),
    { concurrency: 1, discard: true },
  );
});

const findingsFor = Effect.fn("findingsFor")(function* findingsFor(
  files: Readonly<Record<string, string>>,
) {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    "package.json": '{ "name": "root", "type": "module" }\n',
    ...files,
  });
  yield* linkPackages(root);
  const problems = yield* checkDisabledRules(root);
  return pipe(
    sortProblems(problems),
    Arr.map(
      (problem) =>
        `${repositoryFiles.relative(root, problem.file)}:${String(problem.line)} ${problem.rule}`,
    ),
  );
});

const flagsRulesTurnedOff = Effect.gen(function* flagsRulesTurnedOff() {
  const found = yield* findingsFor({
    "vite.config.ts": configExporting(
      '{\n  ...built,\n  lint: { ...built.lint, rules: { ...built.lint.rules, "eslint/no-console": "off" } },\n}',
    ),
    ".oxlintrc.json": "{}\n",
    "apps/web/.textlintrc.json": "{}\n",
  });
  expect(found).toStrictEqual([
    ".oxlintrc.json:1 disabled-rule",
    "apps/web/.textlintrc.json:1 disabled-rule",
    "vite.config.ts:9 disabled-rule",
  ]);
});

const passesConfigWithoutWeakenings = Effect.gen(function* passesConfigWithoutWeakenings() {
  const found = yield* findingsFor({
    "vite.config.ts": configExporting("built"),
    "docs/oxlintrc-notes.md": "# notes\n",
  });
  expect(found).toStrictEqual([]);
});

layer(Layer.merge(fixtureLayer, nodeServicesLayer))("checks are never turned off", (it) => {
  it.effect(
    "flags a rule turned off in vite.config.ts and a check configured beside it",
    () => flagsRulesTurnedOff,
  );
  it.effect("passes a config that turns nothing off", () => passesConfigWithoutWeakenings);
});
