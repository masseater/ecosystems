import {
  DECLARATION_EXTENSION,
  NODE_MODULES_DIRECTORY,
  PACKAGE_JSON_FILE,
  SCRIPT_EXTENSION,
} from "@r_masseater/glossary";
import { publicEntriesOf } from "@r_masseater/pnpm-files";
import type { optionalPeerNames } from "@r_masseater/pnpm-files";
import { findPackageJson } from "@r_masseater/pnpm-files/node";
import { decodePackageJson } from "@r_masseater/pnpm-files/npm";
import { Array as Arr, Effect, Option, Order, String as Str, Record as Rec, pipe } from "effect";

import { RepositoryFiles } from "#/repository-files.ts";

import type { DependencyEntry } from "./dependency-entry.ts";
import { DECLARATIONS_SUFFIXES, SCRIPT_SUFFIXES } from "./script-suffixes.ts";

type PackageJson = Parameters<typeof optionalPeerNames>[0];

type EntryTargets = ReturnType<typeof publicEntriesOf>[number]["targets"];

/** @hime5 repo-kit.package-dependencies.workspace-protocol */
const WORKSPACE_PROTOCOL = "workspace:";

/** @hime5 repo-kit.package-dependencies.types-condition */
const TYPES_CONDITION = "types";

/** @hime5 repo-kit.package-dependencies.types-scope */
const TYPES_SCOPE = "@types/";

/** @hime5 repo-kit.package-dependencies.types-scope-separator */
const TYPES_SCOPE_SEPARATOR = "__";

/** @hime5 repo-kit.package-dependencies.start */
const START = 0;

/** @hime5 repo-kit.package-dependencies.first-target-count */
const FIRST_TARGET_COUNT = 1;

export const readManifest = Effect.fn(function* readManifest(directory: string) {
  const files = yield* RepositoryFiles;
  const text = yield* files.readFile(files.join(directory, PACKAGE_JSON_FILE));
  return pipe(text, Option.flatMap(decodePackageJson));
});

export const installedManifest = Effect.fn(function* installedManifest(name: string, base: string) {
  const files = yield* RepositoryFiles;
  return yield* pipe(
    findPackageJson(name, base),
    Option.match({
      onNone: () => Effect.succeed(Option.none<PackageJson>()),
      onSome: (file) => readManifest(files.dirname(file)),
    }),
  );
});

const targetPathsOf = (targets: EntryTargets): readonly string[] => {
  const declarations = pipe(
    targets,
    Arr.filter(({ conditions }) => Arr.contains(conditions, TYPES_CONDITION)),
  );
  const runtime = pipe(
    targets,
    Arr.filter(({ conditions }) => !Arr.contains(conditions, TYPES_CONDITION)),
  );
  return pipe(
    Arr.appendAll(declarations, Arr.take(runtime, FIRST_TARGET_COUNT)),
    Arr.map(({ file }) => file),
  );
};

const declarationsCandidateFor = (entryPath: string): Option.Option<string> => {
  if (
    pipe(
      DECLARATIONS_SUFFIXES,
      Arr.some((suffix) => Str.endsWith(suffix)(entryPath)),
    )
  ) {
    return Option.some(entryPath);
  }
  return pipe(
    SCRIPT_SUFFIXES,
    Arr.findFirst(([suffix]) => Str.endsWith(suffix)(entryPath)),
    Option.map(
      ([suffix, declaration]) =>
        `${Str.slice(START, entryPath.length - suffix.length)(entryPath)}${declaration}`,
    ),
  );
};

const firstDeclarationsAmong = Effect.fn(function* firstDeclarations(
  directory: string,
  entryPaths: readonly string[],
) {
  const files = yield* RepositoryFiles;
  const candidates = Arr.getSomes(
    pipe(
      entryPaths,
      Arr.map((entryPath) => declarationsCandidateFor(entryPath)),
    ),
  );
  const existing = yield* Effect.filter(
    pipe(
      candidates,
      Arr.map((candidate) => files.join(directory, candidate)),
    ),
    (candidate) => files.exists(candidate),
  );
  return yield* Option.match(Arr.head(existing), {
    onNone: (): Effect.Effect<Option.Option<string>> => Effect.succeedNone,
    onSome: (candidate) => files.realPath(candidate).pipe(Effect.asSome),
  });
});

const importNameOf = (packageName: string): string => {
  if (!Str.startsWith(TYPES_SCOPE)(packageName)) {
    return packageName;
  }
  const unscoped = Str.slice(TYPES_SCOPE.length)(packageName);
  if (!Str.includes(TYPES_SCOPE_SEPARATOR)(unscoped)) {
    return unscoped;
  }
  return `@${Str.replace(TYPES_SCOPE_SEPARATOR, "/")(unscoped)}`;
};

const extensionlessCandidatesOf = (entryPath: string): readonly string[] =>
  pipe(
    entryPath,
    Str.split("/"),
    Arr.last,
    Option.filter((name) => !Str.includes(".")(name)),
    Option.match({
      onNone: () => [entryPath],
      onSome: () => [
        `${entryPath}${SCRIPT_EXTENSION.ts}`,
        `${entryPath}${SCRIPT_EXTENSION.tsx}`,
        `${entryPath}${DECLARATION_EXTENSION.ts}`,
      ],
    }),
  );

const rootEntryPaths = (manifest: PackageJson): readonly string[] =>
  pipe(
    Arr.getSomes([
      Option.fromUndefinedOr(manifest.types),
      Option.fromUndefinedOr(manifest.typings),
      Option.fromUndefinedOr(manifest.main),
    ]),
    Arr.flatMap(extensionlessCandidatesOf),
  );

/** @hime5 repo-kit.package-dependencies.installed-package */
interface InstalledPackage {
  readonly packageName: string;
  readonly directory: string;
  readonly installedDirectory: string;
}

const subpathEntriesOf = Effect.fn(function* subpathEntriesOf(
  installed: InstalledPackage,
  manifest: PackageJson,
) {
  const { packageName, directory, installedDirectory } = installed;
  const found = yield* Effect.forEach(
    publicEntriesOf({ name: importNameOf(packageName), exports: manifest.exports }),
    ({ specifier, targets }) =>
      firstDeclarationsAmong(directory, targetPathsOf(targets)).pipe(
        Effect.map(
          Option.map((declarationsPath) => ({
            packageName,
            specifier,
            declarationsPath,
            installedDirectory,
          })),
        ),
      ),
    { concurrency: 1 },
  );
  return Arr.getSomes(found);
});

const rootEntriesOf = Effect.fn(function* rootEntriesOf(
  installed: InstalledPackage,
  manifest: PackageJson,
) {
  const { packageName, directory, installedDirectory } = installed;
  const rootDeclarations = yield* firstDeclarationsAmong(directory, rootEntryPaths(manifest));
  return rootDeclarations.pipe(
    Option.map((declarationsPath) => ({
      packageName,
      specifier: importNameOf(packageName),
      declarationsPath,
      installedDirectory,
    })),
    Option.toArray,
  );
});

const entriesOfManifest = Effect.fn(function* entriesOfManifest(
  installed: InstalledPackage,
  manifest: PackageJson,
) {
  const subpathEntries = yield* subpathEntriesOf(installed, manifest);
  const rootSpecifier = importNameOf(installed.packageName);
  if (
    pipe(
      subpathEntries,
      Arr.some((entry) => entry.specifier === rootSpecifier),
    )
  ) {
    return subpathEntries;
  }
  const rootEntries = yield* rootEntriesOf(installed, manifest);
  return [...rootEntries, ...subpathEntries];
});

const entriesOfDependency = Effect.fn(function* entriesOfDependency(
  packageName: string,
  directory: string,
) {
  const files = yield* RepositoryFiles;
  const manifest = yield* readManifest(directory);
  if (Option.isNone(manifest)) {
    return [];
  }
  const installedDirectory = yield* files.realPath(directory);
  return yield* entriesOfManifest({ packageName, directory, installedDirectory }, manifest.value);
});

const isWorkspaceRange = Str.startsWith(WORKSPACE_PROTOCOL);

const namesWhere = (
  keep: (range: string) => boolean,
  declared: Readonly<Record<string, string>>,
): readonly string[] =>
  pipe(
    Rec.toEntries(declared),
    Arr.filter(([, range]) => keep(range)),
    Arr.map(([packageName]) => packageName),
  );

const declaredDependencies = (manifest: PackageJson): readonly string[] =>
  namesWhere((range) => !isWorkspaceRange(range), {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
    ...manifest.optionalDependencies,
  });

export const workspaceDependencies = (manifest: PackageJson): readonly string[] =>
  namesWhere(isWorkspaceRange, {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.optionalDependencies,
  });

const entryOrder = Order.mapInput(Order.String, (entry: DependencyEntry) => entry.specifier);

export const dependencyEntries = Effect.fn(function* dependencyEntries(packageDirectory: string) {
  const files = yield* RepositoryFiles;
  const manifest = yield* readManifest(packageDirectory);
  if (Option.isNone(manifest)) {
    const none: readonly DependencyEntry[] = [];
    return none;
  }
  const entries = yield* Effect.forEach(
    declaredDependencies(manifest.value),
    (packageName) =>
      entriesOfDependency(
        packageName,
        files.join(packageDirectory, NODE_MODULES_DIRECTORY, packageName),
      ),
    { concurrency: 1 },
  );
  const sorted: readonly DependencyEntry[] = Arr.sort(
    Arr.dedupeWith(entries.flat(), (left, right) => left.specifier === right.specifier),
    entryOrder,
  );
  return sorted;
});
