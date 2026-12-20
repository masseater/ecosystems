import { readVersionedPackageJson } from "@r_masseater/node-repo/kestrion/npm";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, pipe } from "effect";

import { buildsNativeForHost } from "#/publish-workspace/compat-native.ts";
import { compatMembers } from "#/publish-workspace/compat-workspace.ts";

import type { CompatUnit, PackageUnit } from "./unit-tasks.ts";

const buildsOf = Effect.fn(function* buildsOf(root: string, directory: string) {
  const files = yield* RepositoryFiles;
  const absolute = files.join(root, directory);
  const manifest = yield* readVersionedPackageJson(absolute);
  const closure = yield* compatMembers(absolute, manifest);
  return pipe(
    closure,
    Arr.flatMap(({ manifest: member }): readonly string[] => {
      const build = `${member.name}#build`;
      if (buildsNativeForHost(member)) {
        return [build, `${member.name}#native`];
      }
      return [build];
    }),
  );
});

/** @internal */
export const compatUnitOf = Effect.fn(function* compatUnitOf(root: string, unit: PackageUnit) {
  const builds = yield* buildsOf(root, unit.directory);
  return { ...unit, builds } satisfies CompatUnit;
});
