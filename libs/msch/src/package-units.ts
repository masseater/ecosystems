import { workspaceClosure } from "@r_masseater/repo-kit/project";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Config, Effect, Option, pipe } from "effect";

import { packedWorkspaces } from "#/package/index.ts";
import { isChecked } from "#/publish-workspace/index.ts";
import type { UnitPaths } from "#/run-changed/index.ts";
import { workspaceProjects } from "#/workspace/index.ts";
import type { WorkspaceProject } from "#/workspace/index.ts";

import type { CompatUnits, PackageUnit } from "./unit-tasks.ts";

/** @hime5 msch.package-units.root-unit */
const ROOT_UNIT = ".";

/** @hime5 msch.package-units.member */
type Member = Pick<WorkspaceProject, "directory" | "packageName">;

const unrelatedTo = Effect.fn("unrelatedTo")(function* unrelatedTo(
  root: string,
  members: readonly Member[],
  directory: string,
) {
  const files = yield* RepositoryFiles;
  const closure = yield* workspaceClosure(files.join(root, directory));
  const related = pipe(
    closure,
    Arr.map((reached) => files.relative(root, reached)),
  );
  const others = pipe(
    members,
    Arr.filter((member) => !Arr.contains(related, member.directory)),
  );
  const unrelated = pipe(
    others,
    Arr.map((member) => member.directory),
  );
  const unrelatedPackages = pipe(
    others,
    Arr.flatMap((member) => Option.toArray(member.packageName)),
  );
  return { directory, unrelated, unrelatedPackages } satisfies PackageUnit;
});

const derivedCompat = Effect.fn("derivedCompat")(function* derivedCompat(
  root: string,
  members: readonly Member[],
) {
  const files = yield* RepositoryFiles;
  const checked = yield* Effect.filter(
    pipe(
      members,
      Arr.map((member) => member.directory),
    ),
    (name) => isChecked(files.join(root, name)).pipe(Effect.orElseSucceed(() => false)),
    { concurrency: 1 },
  );
  const workspaces = yield* Effect.forEach(
    checked,
    (directory) => unrelatedTo(root, members, directory),
    { concurrency: 1 },
  );
  const inCi = yield* Config.Boolean("GITHUB_ACTIONS").pipe(Config.withDefault(false));
  return { workspaces, inCi } satisfies CompatUnits;
});

const derivedTreeShaking = Effect.fn("derivedTreeShaking")(function* derivedTreeShaking(
  root: string,
  members: readonly Member[],
) {
  const files = yield* RepositoryFiles;
  const packed = yield* packedWorkspaces(root);
  return yield* Effect.forEach(
    packed,
    ({ directory }) => unrelatedTo(root, members, files.relative(root, directory)),
    { concurrency: 1 },
  );
});

export const packageUnitsOf = Effect.fn("packageUnitsOf")(function* packageUnitsOf(
  root: string,
  units: readonly UnitPaths[],
) {
  const names = pipe(
    units,
    Arr.map(({ name }) => name),
    Arr.filter((name) => name !== ROOT_UNIT),
  );
  const projects = yield* workspaceProjects(root);
  const members = pipe(
    projects,
    Arr.filter(({ directory }) => Arr.contains(names, directory)),
  );
  const compat = yield* derivedCompat(root, members);
  const treeShaking = yield* derivedTreeShaking(root, members);
  return { compat, treeShaking };
});
