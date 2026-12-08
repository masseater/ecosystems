import { refToRelative } from "@pnpm/deps.path";
import { readWantedLockfile as readLockfile } from "@pnpm/lockfile.fs";
import { Array as Arr, Effect, Option, Record as Rec, pipe } from "effect";

import { PACKAGE_JSON_FILE } from "#/package-json/index.ts";

import { PnpmUnreadable } from "./unreadable.ts";

export type WantedLockfile = NonNullable<Awaited<ReturnType<typeof readLockfile>>>;

/** @hime5 node-repo.lockfile.project-snapshot */
export type ProjectSnapshot = WantedLockfile["importers"][keyof WantedLockfile["importers"]];

/** @hime5 node-repo.lockfile.resolved-dependencies */
export type ResolvedDependencies = Readonly<NonNullable<ProjectSnapshot["dependencies"]>>;

/** @hime5 node-repo.lockfile.resolved-sections */
type ResolvedSections = Readonly<
  Partial<Pick<ProjectSnapshot, "dependencies" | "devDependencies" | "optionalDependencies">>
>;

/** @hime5 node-repo.lockfile.locked-node */
export interface LockedNode {
  readonly id: string;
  readonly dependencies: readonly string[];
}

/** @hime5 node-repo.lockfile.root-importer */
const ROOT_IMPORTER = ".";

export { parse as parseDependencyPath } from "@pnpm/deps.path";

export const readWantedLockfile = (
  root: string,
): Effect.Effect<Option.Option<WantedLockfile>, PnpmUnreadable> =>
  Effect.tryPromise({
    try: () => readLockfile(root, { ignoreIncompatible: false }),
    catch: (cause) => PnpmUnreadable.make({ root, reason: String(cause) }),
  }).pipe(Effect.map(Option.fromNullishOr));

export const lockedPackageIds = (
  root: string,
): Effect.Effect<Option.Option<readonly string[]>, PnpmUnreadable> =>
  readWantedLockfile(root).pipe(
    Effect.map(
      Option.flatMap(({ packages }) => Option.map(Option.fromUndefinedOr(packages), Rec.keys)),
    ),
  );

export const depPathsOf = (resolved: ResolvedDependencies | undefined): readonly string[] =>
  pipe(
    Rec.toEntries(resolved ?? {}),
    Arr.flatMap(([name, reference]) =>
      Option.toArray(Option.fromNullishOr(refToRelative(reference, name))),
    ),
  );

const importerManifest = (id: string): string => {
  if (id === ROOT_IMPORTER) {
    return PACKAGE_JSON_FILE;
  }
  return `${id}/${PACKAGE_JSON_FILE}`;
};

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

export const lockedGraph = (
  root: string,
): Effect.Effect<Option.Option<readonly LockedNode[]>, PnpmUnreadable> =>
  readWantedLockfile(root).pipe(Effect.map(Option.map(nodesOf)));
