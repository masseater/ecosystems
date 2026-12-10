import { PACKAGE_JSON_FILE } from "@r_masseater/node-repo/kestrion";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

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

/** @hime5 msch.git-subpath.rule */
const RULE: RuleName = "git-subpath-dependency";

/** @hime5 msch.git-subpath.workspace-file */
const WORKSPACE_FILE = "pnpm-workspace.yaml";

/** @hime5 msch.git-subpath.one */
const ONE = 1;

/** @hime5 msch.git-subpath.path-param */
const PATH_PARAM = "path:";

/** @hime5 msch.git-subpath.excluded */
const EXCLUDED: readonly string[] = [
  ":(exclude,attr:linguist-vendored)",
  ":(exclude,attr:linguist-generated)",
];

const isGitSubpath = (specifier: string): boolean => {
  const hash = Str.indexOf("#")(specifier);
  if (Option.isNone(hash)) {
    return false;
  }
  const fragment = Str.slice(hash.value + ONE)(specifier);
  return pipe(Str.split("&")(fragment), Arr.some(Str.startsWith(PATH_PARAM)));
};

const problemsFor =
  (file: string, source: string, offsetOf: (found: Specified) => number) =>
  (found: readonly Specified[]): readonly Problem[] =>
    pipe(
      found,
      Arr.filter(({ specifier }) => isGitSubpath(specifier)),
      Arr.map((entry): Problem => ({
        file,
        ...positionOf(source)(offsetOf(entry)),
        rule: RULE,
        message: `Git subpath dependencies are banned. Publish the package to npm and depend on a released version instead of \`${Str.trim(entry.specifier)}\`.`,
      })),
    );

const manifestProblems = (entry: Listed, source: string): readonly Problem[] =>
  problemsFor(entry.file, source, manifestOffsetIn(source))(manifestSpecifiers(source));

const workspaceSpecifiers = (settings: Fields): readonly Specified[] => [
  ...specifiedIn(settings["catalog"]),
  ...pipe(fieldsOf(settings["catalogs"]), Rec.values, Arr.flatMap(specifiedIn)),
  ...specifiedIn(settings["overrides"]),
];

const workspaceProblems = Effect.fn("workspaceProblems")(function* workspaceProblems(root: string) {
  const files = yield* RepositoryFiles;
  const file = files.join(root, WORKSPACE_FILE);
  const settings = yield* workspaceManifest(root);
  const source = yield* files.readFile(file);
  return pipe(
    Option.all({ settings, source }),
    Option.map(({ settings: held, source: text }) =>
      problemsFor(file, text, ({ name }) => entryOffsetIn(text)(name))(
        workspaceSpecifiers(fieldsOf(held)),
      ),
    ),
    Option.getOrElse((): readonly Problem[] => []),
  );
});

/** @internal */
export const checkGitSubpath = Effect.fn("checkGitSubpath")(function* checkGitSubpath(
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
  const fromWorkspace = yield* workspaceProblems(root);
  return [...fromManifests, ...fromWorkspace];
});
