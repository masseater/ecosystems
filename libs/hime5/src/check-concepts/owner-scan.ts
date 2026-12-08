import { dependencyEntries } from "@r_masseater/repo-kit/package-dependencies";
import { mentions, withProject } from "@r_masseater/repo-kit/project";
import type { Workspace } from "@r_masseater/repo-kit/project";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { OWNER_TAG } from "./concept-tags.ts";
import { combineOwnerScans, ownersIn } from "./owners.ts";

/** @hime5 hime5.owner-scan.package-json */
const PACKAGE_JSON = "package.json";

const nearestPackageDirectory = (
  directory: string,
  root: string,
): Effect.Effect<string, never, RepositoryFiles> =>
  Effect.gen(function* nearestPackage() {
    const files = yield* RepositoryFiles;
    const hasManifest = yield* files.exists(files.join(directory, PACKAGE_JSON));
    const parent = files.dirname(directory);
    if (hasManifest || directory === root || parent === directory) {
      return directory;
    }
    return yield* nearestPackageDirectory(parent, root);
  });

const hasTaggedDependency =
  (workspace: Workspace, tag: string) =>
  (configPath: string): Effect.Effect<boolean, never, RepositoryFiles> =>
    Effect.gen(function* checkDependencies() {
      const files = yield* RepositoryFiles;
      const directory = yield* nearestPackageDirectory(files.dirname(configPath), workspace.root);
      const entries = yield* dependencyEntries(directory);
      const texts = yield* Effect.forEach(
        entries,
        (entry) => files.readFile(entry.declarationsPath),
        { concurrency: 1 },
      );
      const includesTag = Str.includes(tag);
      return pipe(
        texts,
        Arr.some((text) => Option.exists(text, includesTag)),
      );
    });

export const scanOwners = Effect.fn("scanOwners")(function* scanOwners(
  workspace: Workspace,
  configPaths: readonly string[],
) {
  const tag = `@${OWNER_TAG}`;
  const localMentions = mentions(tag)(workspace.compiler);
  const depMentions = hasTaggedDependency(workspace, tag);
  const ownerConfigs = yield* pipe(
    configPaths,
    Effect.filter((configPath) =>
      Effect.gen(function* checkConfig() {
        if (yield* localMentions(configPath)) {
          return true;
        }
        return yield* depMentions(configPath);
      }),
    ),
  );
  const scans = yield* Effect.forEach(
    ownerConfigs,
    (configPath) =>
      withProject(workspace)(configPath)((project) => Effect.sync(() => ownersIn(project))),
    { concurrency: 1 },
  );
  return combineOwnerScans(Arr.getSomes(scans));
});
