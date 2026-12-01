import { layer } from "@effect/vitest";
import { Array as Arr, Effect, pipe } from "effect";
import { expect } from "vite-plus/test";

import { sortProblems } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { fixtureLayer, gitRepositoryWith } from "#/shared/lib/repository.test.support.ts";

import { checkReleasePlease } from "./release-please.ts";

const findingsFor = Effect.fn("findingsFor")(function* findingsFor(
  files: Readonly<Record<string, string>>,
) {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith(files);
  const problems = yield* checkReleasePlease(root);
  return pipe(
    sortProblems(problems),
    Arr.map((problem) => `${repositoryFiles.relative(root, problem.file)} ${problem.rule}`),
  );
});

const flagsReleasePleaseFiles = Effect.gen(function* flagsReleasePleaseFiles() {
  const found = yield* findingsFor({
    "release-please-config.json": "{}\n",
    "libs/kit/.release-please-manifest.json": "{}\n",
    "package.json": '{ "name": "root" }\n',
  });
  expect(found).toStrictEqual([
    "libs/kit/.release-please-manifest.json release-please",
    "release-please-config.json release-please",
  ]);
});

const passesManualReleases = Effect.gen(function* passesManualReleases() {
  const found = yield* findingsFor({
    "package.json": '{ "name": "root", "version": "1.0.0" }\n',
    "docs/release-please-notes.md": "# notes\n",
  });
  expect(found).toStrictEqual([]);
});

layer(fixtureLayer)("releases are manual", (it) => {
  it.effect("flags the files of release-please", () => flagsReleasePleaseFiles);
  it.effect("passes a repository that bumps versions by hand", () => passesManualReleases);
});
