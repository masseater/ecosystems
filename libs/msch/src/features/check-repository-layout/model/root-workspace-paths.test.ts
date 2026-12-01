import { layer } from "@effect/vitest";
import { Array as Arr, Effect, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { fixtureLayer, gitRepositoryWith } from "#/shared/lib/repository.test.support.ts";

import { checkRootWorkspacePaths } from "./root-workspace-paths.ts";

const findingsFor = Effect.fn("findingsFor")(function* findingsFor(config: string) {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    "pnpm-workspace.yaml": "packages:\n  - libs/*\n",
    "package.json": '{ "name": "root" }\n',
    "libs/kit/package.json": '{ "name": "kit" }\n',
    "vite.config.ts": config,
  });
  const problems = yield* checkRootWorkspacePaths(root);
  return pipe(
    problems,
    Arr.map(
      ({ file, line, rule }) => `${repositoryFiles.relative(root, file)}:${String(line)} ${rule}`,
    ),
  );
});

const flagsWorkspacePaths = Effect.gen(function* flagsWorkspacePaths() {
  const found = yield* findingsFor(
    'export default {\n  msch: { lint: { overrides: [{ files: ["libs/kit/src/**"] }] } },\n  run: { tasks: { check: "vp run --filter libs/kit" } },\n};\n',
  );
  expect(found).toStrictEqual([
    "vite.config.ts:2 root-workspace-path",
    "vite.config.ts:3 root-workspace-path",
  ]);
});

const passesPathsOfEveryWorkspace = Effect.gen(function* passesPathsOfEveryWorkspace() {
  const found = yield* findingsFor(
    'export default {\n  msch: { lint: { overrides: [{ files: ["**/*.ts", "libs/kitchen/**"] }] } },\n};\n',
  );
  expect(found).toStrictEqual([]);
});

layer(fixtureLayer)("the root config holds only what applies to every workspace", (it) => {
  it.effect("flags a path inside one workspace", () => flagsWorkspacePaths);
  it.effect(
    "passes patterns for every workspace and names that only start like one",
    () => passesPathsOfEveryWorkspace,
  );
});
