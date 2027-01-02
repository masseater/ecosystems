import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Record as Rec, pipe } from "effect";

import { findWorkspaceProjects } from "./projects.ts";

/** @hime5 pnpm-files.test.projects.finds-projects */
const findsProjects = Effect.gen(function* findsProjects() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const files = {
    "package.json": '{"name":"root","private":true}\n',
    "packages/a/package.json": '{"name":"alpha"}\n',
    "packages/b/package.json": '{"name":"beta"}\n',
    "other/c/package.json": '{"name":"gamma"}\n',
  };
  yield* Effect.forEach(
    Rec.toEntries(files),
    ([name, text]) => {
      const file = path.join(root, name);
      return pipe(
        fileSystem.makeDirectory(path.dirname(file), { recursive: true }),
        Effect.andThen(fileSystem.writeFileString(file, text)),
      );
    },
    { concurrency: 1, discard: true },
  );
  const projects = yield* findWorkspaceProjects(root, ["packages/*"]);
  const names = pipe(
    projects,
    Arr.map(({ manifest }) => manifest.name),
  );

  expect(names).toStrictEqual(["root", "alpha", "beta"]);
}).pipe(Effect.scoped);

layer(nodeServices)("workspace projects", (it) => {
  it.effect("finds the root and the packages that match the patterns", () => findsProjects);
});
