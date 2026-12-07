import { layer } from "@effect/vitest";
import { sortProblems } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { changedRepositoryWith, fixtureLayer } from "@r_masseater/repo-kit/repository-fixtures";
import { Array as Arr, ConfigProvider, Effect, pipe } from "effect";
import { expect } from "vite-plus/test";

import { checkPackageVersions } from "./package-versions.ts";

/** Writes a package manifest with a name and version. */
const manifest = (name: string, version: string, extra = ""): string =>
  `{\n  "name": "${name}",\n  "version": "${version}"${extra}\n}\n`;

/**
 * Compares changes against the current commit.
 * @hime5 msch.test.package-versions.with-base
 */
const withBase = ConfigProvider.fromUnknown({ VPA_BASE: "HEAD" });

/**
 * Expects findings for packages whose code changed while their version stayed.
 * @hime5 msch.test.package-versions.flags-changes-that-keep-the-version
 */
const flagsChangesThatKeepTheVersion = Effect.gen(function* flagsChanges() {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* changedRepositoryWith(
    {
      "libs/kept/package.json": manifest("kept", "1.0.0"),
      "libs/kept/src/a.ts": "export const a = 1;\n",
      "libs/bumped/package.json": manifest("bumped", "1.0.0"),
      "libs/bumped/src/a.ts": "export const a = 1;\n",
      "libs/tested/package.json": manifest("tested", "1.0.0"),
      "libs/tested/src/a.test.ts": "export const a = 1;\n",
      "libs/hidden/package.json": manifest("hidden", "1.0.0", ',\n  "private": true'),
      "libs/hidden/src/a.ts": "export const a = 1;\n",
      "libs/unchanged/package.json": manifest("unchanged", "1.0.0"),
      "libs/bundler/package.json": manifest(
        "bundler",
        "1.0.0",
        ',\n  "devDependencies": { "hidden": "workspace:*" }',
      ),
    },
    {
      "libs/kept/src/a.ts": "export const a = 2;\n",
      "libs/bumped/package.json": manifest("bumped", "1.1.0"),
      "libs/bumped/src/a.ts": "export const a = 2;\n",
      "libs/tested/src/a.test.ts": "export const a = 2;\n",
      "libs/hidden/src/a.ts": "export const a = 2;\n",
    },
  );
  const problems = yield* checkPackageVersions(root).pipe(
    Effect.provideService(ConfigProvider.ConfigProvider, withBase),
  );

  expect(
    pipe(
      sortProblems(problems),
      Arr.map(
        (problem) =>
          `${repositoryFiles.relative(root, problem.file)}:${String(problem.line)} ${problem.rule} ${problem.message}`,
      ),
    ),
  ).toStrictEqual([
    "libs/bundler/package.json:3 unbumped-package hidden, which bundler bundles, changed, but the version of bundler, 1.0.0, is not above 1.0.0, the version of the base or of main. Another change may already publish 1.0.0. Bump the version above 1.0.0.",
    "libs/kept/package.json:3 unbumped-package kept changed, but the version of kept, 1.0.0, is not above 1.0.0, the version of the base or of main. Another change may already publish 1.0.0. Bump the version above 1.0.0.",
  ]);
});

layer(fixtureLayer)("package versions", (it) => {
  it.effect(
    "flags a changed package, or one whose bundled private package changed, that keeps the version main holds",
    () => flagsChangesThatKeepTheVersion,
  );
});
