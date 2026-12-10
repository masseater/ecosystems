import { PACKAGE_JSON_FILE } from "@r_masseater/node-repo/kestrion";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import semver from "semver";

import {
  entryOffsetIn,
  fieldsOf,
  manifestOffsetIn,
  manifestSpecifiers,
  specifiedIn,
} from "#/package/index.ts";
import type { Fields, Specified } from "#/package/index.ts";
import { scanText } from "#/scanned-files.ts";
import type { Listed } from "#/scanned-files.ts";
import { positionOf } from "#/text-position.ts";
import { workspaceManifest } from "#/workspace/index.ts";

/** @hime5 msch.exact-versions.rule */
const RULE: RuleName = "version-range";

/** @hime5 msch.exact-versions.workspace-file */
const WORKSPACE_FILE = "pnpm-workspace.yaml";

/** @hime5 msch.exact-versions.npm-prefix */
const NPM_PREFIX = "npm:";

/** @hime5 msch.exact-versions.path-like */
const PATH_LIKE = "/";

/** @hime5 msch.exact-versions.start */
const START = 0;

/** @hime5 msch.exact-versions.one */
const ONE = 1;

/** @hime5 msch.exact-versions.excluded */
const EXCLUDED: readonly string[] = [
  ":(exclude,attr:linguist-vendored)",
  ":(exclude,attr:linguist-generated)",
];

/** @hime5 msch.exact-versions.message */
const MESSAGE =
  "is a range. The lockfile decides the version anyway, so a range only lets the next install move it without a diff. Write the exact version the lockfile resolves; `msch publish` widens `dependencies` and `peerDependencies` to `^` in the published package.";

/** @hime5 msch.exact-versions.scheme-characters */
const SCHEME_CHARACTERS = new Set(Str.split("")("abcdefghijklmnopqrstuvwxyz+"));

const versionOf = (specifier: string): string => {
  if (!Str.startsWith(NPM_PREFIX)(specifier)) {
    return specifier;
  }
  const rest = Str.slice(NPM_PREFIX.length)(specifier);
  const separator = Str.lastIndexOf("@")(rest);
  if (Option.isNone(separator) || separator.value === START) {
    return specifier;
  }
  const version = Str.slice(separator.value + ONE)(rest);
  if (Str.isNonEmpty(version)) {
    return version;
  }
  return specifier;
};

const hasProtocol = (specifier: string): boolean => {
  if (URL.canParse(specifier)) {
    return true;
  }
  const colon = Str.indexOf(":")(specifier);
  if (Option.isNone(colon) || colon.value === START) {
    return false;
  }
  const scheme = Str.slice(START, colon.value)(specifier);
  return pipe(
    Str.split("")(scheme),
    Arr.every((character) => SCHEME_CHARACTERS.has(character)),
  );
};

/** @internal */
export const isRange = (specifier: string): boolean => {
  const version = versionOf(specifier);
  return (
    !hasProtocol(version) && !Str.includes(PATH_LIKE)(version) && semver.valid(version) === null
  );
};

const problemsFor =
  (file: string, source: string, offsetOf: (found: Specified) => number) =>
  (found: readonly Specified[]): readonly Problem[] =>
    pipe(
      found,
      Arr.filter(({ specifier }) => isRange(specifier)),
      Arr.map((range): Problem => ({
        file,
        ...positionOf(source)(offsetOf(range)),
        rule: RULE,
        message: `\`${range.name}\` \`${range.specifier}\` ${MESSAGE}`,
      })),
    );

const manifestProblems = (entry: Listed, source: string): readonly Problem[] =>
  problemsFor(entry.file, source, manifestOffsetIn(source))(manifestSpecifiers(source));

const catalogSpecifiers = (settings: Fields): readonly Specified[] => [
  ...specifiedIn(settings["catalog"]),
  ...pipe(fieldsOf(settings["catalogs"]), Rec.values, Arr.flatMap(specifiedIn)),
];

const catalogProblems = Effect.fn("catalogProblems")(function* catalogProblems(root: string) {
  const files = yield* RepositoryFiles;
  const file = files.join(root, WORKSPACE_FILE);
  const settings = yield* workspaceManifest(root);
  const source = yield* files.readFile(file);
  return pipe(
    Option.all({ settings, source }),
    Option.map(({ settings: held, source: text }) =>
      problemsFor(file, text, ({ name }) => entryOffsetIn(text)(name))(
        catalogSpecifiers(fieldsOf(held)),
      ),
    ),
    Option.getOrElse((): readonly Problem[] => []),
  );
});

/** @internal */
export const checkExactVersions = Effect.fn("checkExactVersions")(function* checkExactVersions(
  root: string,
) {
  const files = yield* RepositoryFiles;
  const manifests = yield* files.matchingFiles(root, [
    `:(glob)**/${PACKAGE_JSON_FILE}`,
    ...EXCLUDED,
  ]);
  const listed = pipe(
    manifests,
    Arr.map((name): Listed => ({ name, file: files.join(root, name) })),
  );
  const fromManifests = yield* scanText(listed, manifestProblems);
  const fromCatalogs = yield* catalogProblems(root);
  return [...fromManifests, ...fromCatalogs];
});
