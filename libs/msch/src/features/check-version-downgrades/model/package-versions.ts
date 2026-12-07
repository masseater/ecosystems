import { DEPENDENCY_SECTIONS, namesIn } from "@r_masseater/node-repo/kestrion";
import { decodePackageJson, decodeVersionedPackageJson } from "@r_masseater/node-repo/kestrion/npm";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import semver from "semver";

import { baseName, baseRevision } from "#/shared/lib/base-revision.ts";
import { manifestTexts } from "#/shared/lib/manifest-texts.ts";
import type { ManifestText } from "#/shared/lib/manifest-texts.ts";

/**
 * Rule name of findings about a published package that changed without a version bump.
 * @hime5 msch.package-versions.rule
 */
const RULE: RuleName = "unbumped-package";

/**
 * Paths of files that never reach the published package, such as tests, fixtures and agent docs, so
 * changing them needs no bump.
 * @hime5 msch.package-versions.unshipped
 */
const UNSHIPPED =
  /(?:\.test\.[\w.]+$|(?:^|\/)(?:fixtures|__tests__|tests?)\/|(?:^|\/)(?:AGENTS|CLAUDE|CHANGELOG)\.md$)/u;

/**
 * Placeholder version marking a workspace that is never published.
 * @hime5 msch.package-versions.unversioned
 */
const UNVERSIONED = "0.0.0";

/**
 * One-based line reported when a manifest has no version line.
 * @hime5 msch.package-versions.first-line
 */
const FIRST_LINE = 1;

/**
 * One-based column every finding points at.
 * @hime5 msch.package-versions.first-column
 */
const FIRST_COLUMN = 1;

/**
 * How many manifests are read from git revisions at once.
 * @hime5 msch.package-versions.read-concurrency
 */
const READ_CONCURRENCY = 16;

/**
 * A published workspace with its manifest file, directory, name, version, text and dependency
 * names.
 */
interface Package {
  readonly file: string;
  readonly directory: string;
  readonly name: string;
  readonly version: string;
  readonly text: string;
  readonly depends: readonly string[];
}

/**
 * A private workspace that published packages may bundle, with its directory and dependency names.
 */
interface Hidden {
  readonly directory: string;
  readonly depends: readonly string[];
}

/** Private workspaces keyed by package name. */
type HiddenPackages = ReadonlyMap<string, Hidden>;

/**
 * Final path segment, removed to get a file's directory.
 * @hime5 msch.package-versions.last-segment
 */
const LAST_SEGMENT = /[^/]*$/u;

/** Strips the file name from a path, keeping the trailing slash. */
const directoryOf = (file: string): string => Str.replace(LAST_SEGMENT, "")(file);

/**
 * Reads a manifest as a published package, skipping private ones and those at the placeholder
 * version.
 */
const packageAt = (file: string, text: string): Option.Option<Package> =>
  pipe(
    decodeVersionedPackageJson(text),
    Option.filter(({ private: hidden, version }) => hidden !== true && version !== UNVERSIONED),
    Option.map((manifest): Package => ({
      file,
      directory: directoryOf(file),
      name: manifest.name,
      version: manifest.version,
      text,
      depends: namesIn(manifest, DEPENDENCY_SECTIONS),
    })),
  );

/** Reads a manifest as a named private workspace entry. */
const hiddenAt = (file: string, text: string): Option.Option<readonly [string, Hidden]> =>
  pipe(
    decodePackageJson(text),
    Option.filter((manifest) => manifest.private === true),
    Option.flatMap((manifest) =>
      Option.map(Option.fromUndefinedOr(manifest.name), (name): readonly [string, Hidden] => [
        name,
        { directory: directoryOf(file), depends: namesIn(manifest, DEPENDENCY_SECTIONS) },
      ]),
    ),
  );

/**
 * Adds a private workspace and, transitively, the private workspaces it depends on to the set
 * already seen.
 */
const visit = (
  hidden: HiddenPackages,
  seen: ReadonlySet<string>,
  name: string,
): ReadonlySet<string> => {
  if (seen.has(name)) {
    return seen;
  }
  return Option.match(Option.fromUndefinedOr(hidden.get(name)), {
    onNone: () => seen,
    onSome: (found) => {
      const added: ReadonlySet<string> = new Set([...seen, name]);
      return Arr.reduce(found.depends, added, (next, dependency) =>
        visit(hidden, next, dependency),
      );
    },
  });
};

/** Lists every private workspace reached through the given dependencies. */
const bundledBy = (hidden: HiddenPackages, depends: readonly string[]): readonly string[] => [
  ...Arr.reduce(depends, new Set<string>() as ReadonlySet<string>, (seen, name) =>
    visit(hidden, seen, name),
  ),
];

/** Collects the private workspaces of the repository by name. */
const hiddenPackagesIn = (manifests: readonly ManifestText[]): HiddenPackages =>
  new Map(
    pipe(
      manifests,
      Arr.flatMap(({ file, text }) => Option.toArray(hiddenAt(file, text))),
    ),
  );

/** Reads the valid semver version of the named package from a manifest at some revision. */
const versionAt = (name: string, text: Option.Option<string>): Option.Option<string> =>
  pipe(
    text,
    Option.flatMap(decodeVersionedPackageJson),
    Option.filter((manifest) => manifest.name === name),
    Option.map(({ version }) => version),
    Option.filter((version) => semver.valid(version) !== null),
  );

/** Finds the line of the version field in a manifest so the finding points there. */
const versionLine = (text: string): number =>
  pipe(
    Str.split(text, "\n"),
    Arr.findFirstIndex((line) => Str.includes('"version"')(line)),
    Option.match({ onNone: () => FIRST_LINE, onSome: (index) => index + FIRST_LINE }),
  );

/** Tells whether a changed file inside the directory reaches the published package. */
const shippedChange = (directory: string, changed: readonly string[]): boolean =>
  pipe(
    changed,
    Arr.some((name) => Str.startsWith(directory)(name) && !UNSHIPPED.test(name)),
  );

/** Picks the greater of two semver versions. */
const higher = (left: string, right: string): string => {
  if (semver.gt(right, left)) {
    return right;
  }
  return left;
};

/** Picks the highest of the base and main versions, the one the current version must exceed. */
const floorOf = (versions: readonly Option.Option<string>[]): Option.Option<string> => {
  let floor = Option.none<string>();
  for (const version of Arr.getSomes(versions)) {
    floor = Option.match(floor, {
      onNone: () => Option.some(version),
      onSome: (lowest) => Option.some(higher(version, lowest)),
    });
  }
  return floor;
};

/** Names the package, or a private workspace it bundles, whose shipped files changed. */
const changedPart = (
  hidden: HiddenPackages,
  changed: readonly string[],
  pack: Package,
): Option.Option<string> => {
  if (shippedChange(pack.directory, changed)) {
    return Option.some(pack.name);
  }
  return pipe(
    bundledBy(hidden, pack.depends),
    Arr.findFirst((name) =>
      Option.exists(Option.fromUndefinedOr(hidden.get(name)), ({ directory }) =>
        shippedChange(directory, changed),
      ),
    ),
    Option.map((name) => `${name}, which ${pack.name} bundles,`),
  );
};

/**
 * Explains that a changed package keeps a version not above the base or main and asks for a bump.
 */
const message = ({ name, version }: Package, part: string, floor: string): string =>
  `${part} changed, but the version of ${name}, ${version}, is not above ${floor}, the version of the base or of main. Another change may already publish ${floor}. Bump the version above ${floor}.`;

/**
 * Reports published packages whose shipped files or bundled private workspaces changed since the
 * base while their version is not above the base or main.
 * @internal
 */
export const checkPackageVersions = Effect.fn("checkPackageVersions")(
  function* checkPackageVersions(root: string) {
    const files = yield* RepositoryFiles;
    const base = yield* baseRevision(root);
    if (Option.isNone(base)) {
      return [];
    }
    const tip = yield* baseName;
    const changed = yield* files.changedFiles(root, base.value);
    const manifests = yield* manifestTexts(root);
    const hidden = hiddenPackagesIn(manifests);
    const found = yield* Effect.forEach(
      pipe(
        manifests,
        Arr.flatMap(({ file, text }) => Option.toArray(packageAt(file, text))),
        Arr.flatMap((pack) =>
          pipe(
            changedPart(hidden, changed, pack),
            Option.map((part) => ({ pack, part })),
            Option.toArray,
          ),
        ),
      ),
      ({ pack, part }) =>
        Effect.gen(function* compare() {
          const before = yield* files.readAtRevision(root, base.value, pack.file);
          const claimed = yield* files.readAtRevision(root, tip, pack.file);
          const floor = floorOf([versionAt(pack.name, before), versionAt(pack.name, claimed)]);
          return pipe(
            floor,
            Option.filter((lowest) => !semver.gt(pack.version, lowest)),
            Option.map((lowest): Problem => ({
              file: files.join(root, pack.file),
              line: versionLine(pack.text),
              column: FIRST_COLUMN,
              rule: RULE,
              message: message(pack, part, lowest),
            })),
            Option.toArray,
          );
        }),
      { concurrency: READ_CONCURRENCY },
    );
    return Arr.flatten(found);
  },
);
