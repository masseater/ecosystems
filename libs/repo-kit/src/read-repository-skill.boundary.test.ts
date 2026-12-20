import { layer } from "@effect/vitest";
import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "./repository-files.ts";
import { FixtureFiles, fixtureLayer, gitRepositoryWith } from "./repository-fixtures.ts";

const sourcesOf = (names: readonly string[]): readonly string[] =>
  pipe(names, Arr.filter(Str.endsWith(".ts")));

/** @hime5 repo-kit.test.read-repository-skill.repository-with-dependency */
const repositoryWithDependency = Effect.gen(function* repositoryWithDependency() {
  const fixtures = yield* FixtureFiles;
  const files = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    ".gitignore": "node_modules/\n",
    "src/main.ts": "export {};\n",
  });
  yield* fixtures.writeFile(files.join(root, "node_modules/dep/index.ts"), "export {};\n");
  return root;
});

/** @hime5 repo-kit.test.read-repository-skill.lists-sources */
const listsSources = Effect.gen(function* listsSources() {
  const files = yield* RepositoryFiles;
  const root = yield* repositoryWithDependency;

  const listed = yield* files.listedFiles(root);

  expect(sourcesOf(listed)).toStrictEqual(["src/main.ts"]);
});

/** @hime5 repo-kit.test.read-repository-skill.walk-reads-dependencies */
const walkReadsDependencies = Effect.gen(function* walkReadsDependencies() {
  const files = yield* RepositoryFiles;
  const root = yield* repositoryWithDependency;

  const walked = yield* files.walkDirectory(root);

  expect(sourcesOf(walked)).not.toStrictEqual(["src/main.ts"]);
});

layer(fixtureLayer)("skill task: read-repository", (it) => {
  it.effect("lists only the sources Git would track", () => listsSources);

  it.effect("rejects walking the directory, which reads node_modules", () => walkReadsDependencies);
});
