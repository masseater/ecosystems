import { refToRelative } from "@pnpm/deps.path";
import { readWantedLockfile as readLockfile } from "@pnpm/lockfile.fs";
import { Array as Arr, Effect, Option, Record as Rec, pipe } from "effect";

import { PACKAGE_JSON_FILE } from "#/package-json/index.ts";

import { PnpmUnreadable } from "./unreadable.ts";

/** The lockfile as pnpm reads it. */
export type WantedLockfile = NonNullable<Awaited<ReturnType<typeof readLockfile>>>;

/** What the lockfile records for one workspace. */
export type ProjectSnapshot = WantedLockfile["importers"][keyof WantedLockfile["importers"]];

/** The locked versions of one section of a workspace's dependencies. */
export type ResolvedDependencies = Readonly<NonNullable<ProjectSnapshot["dependencies"]>>;

/** The dependency sections of a workspace that the lockfile resolves. */
type ResolvedSections = Readonly<
  Partial<Pick<ProjectSnapshot, "dependencies" | "devDependencies" | "optionalDependencies">>
>;

/** A workspace manifest or locked package with what it depends on. */
export interface LockedNode {
  readonly id: string;
  readonly dependencies: readonly string[];
}

/**
 * Lockfile id of the root workspace.
 * @hime5 node-repo.lockfile.root-importer
 */
const ROOT_IMPORTER = ".";

export { parse as parseDependencyPath } from "@pnpm/deps.path";

/** Reads the lockfile of a repository, if it has one. */
export const readWantedLockfile = (
  root: string,
): Effect.Effect<Option.Option<WantedLockfile>, PnpmUnreadable> =>
  Effect.tryPromise({
    try: () => readLockfile(root, { ignoreIncompatible: false }),
    catch: (cause) => PnpmUnreadable.make({ root, reason: String(cause) }),
  }).pipe(Effect.map(Option.fromNullishOr));

/** Lists the ids of every locked package. */
export const lockedPackageIds = (
  root: string,
): Effect.Effect<Option.Option<readonly string[]>, PnpmUnreadable> =>
  readWantedLockfile(root).pipe(
    Effect.map(
      Option.flatMap(({ packages }) => Option.map(Option.fromUndefinedOr(packages), Rec.keys)),
    ),
  );

/** Turns resolved dependencies into the ids of the locked packages. */
export const depPathsOf = (resolved: ResolvedDependencies | undefined): readonly string[] =>
  pipe(
    Rec.toEntries(resolved ?? {}),
    Arr.flatMap(([name, reference]) =>
      Option.toArray(Option.fromNullishOr(refToRelative(reference, name))),
    ),
  );

/** Finds the manifest file of a workspace from its lockfile id. */
const importerManifest = (id: string): string => {
  if (id === ROOT_IMPORTER) {
    return PACKAGE_JSON_FILE;
  }
  return `${id}/${PACKAGE_JSON_FILE}`;
};

/** Lists every workspace and locked package with what it depends on. */
const nodesOf = (lockfile: WantedLockfile): readonly LockedNode[] => [
  ...pipe(
    Rec.toEntries(lockfile.importers),
    Arr.map(([id, project]) => ({
      id: importerManifest(id),
      dependencies: [
        ...depPathsOf(project.dependencies),
        ...depPathsOf(project.devDependencies),
        ...depPathsOf(project.optionalDependencies),
      ],
    })),
  ),
  ...pipe(
    Rec.toEntries(lockfile.packages ?? {}),
    Arr.map(([id, snapshot]: readonly [string, ResolvedSections]) => ({
      id,
      dependencies: [
        ...depPathsOf(snapshot.dependencies),
        ...depPathsOf(snapshot.optionalDependencies),
      ],
    })),
  ),
];

/** Reads the dependency graph the lockfile records. */
export const lockedGraph = (
  root: string,
): Effect.Effect<Option.Option<readonly LockedNode[]>, PnpmUnreadable> =>
  readWantedLockfile(root).pipe(Effect.map(Option.map(nodesOf)));
