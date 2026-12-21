import { createRequire } from "node:module";

import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";

import type { API } from "#/compiler.ts";
import { withIndexedProject } from "#/project/index.ts";
import type { IndexedProject, Workspace } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";

import { generatedProbeOf, ownInputs, recordedInputs } from "./recorded-files.ts";
import type { Recorded } from "./recorded-files.ts";
import { mergeInputs } from "./unit-inputs.ts";
import type { UnitInputs } from "./unit-inputs.ts";

/** @hime5 repo-kit.project-inputs.json-suffix */
const JSON_SUFFIX = ".json";

/** @hime5 repo-kit.project-inputs.dependency-segment */
const DEPENDENCY_SEGMENT = "/node_modules/";

/** @hime5 repo-kit.project-inputs.relative-prefixes */
const RELATIVE_PREFIXES = ["./", "../", "/"] as const;

/** @hime5 repo-kit.project-inputs.parent-prefix */
const PARENT_PREFIX = "..";

/** @hime5 repo-kit.project-inputs.listing-concurrency */
const LISTING_CONCURRENCY = 16;

/** @hime5 repo-kit.project-inputs.directory-files */
const DIRECTORY_FILES = ["package.json", ".gitattributes"] as const;

/** @hime5 repo-kit.project-inputs.extends-field */
const ExtendsField = Schema.Union([Schema.String, Schema.Array(Schema.String)]);

/** @hime5 repo-kit.project-inputs.raw-config */
const RawConfig = Schema.Struct({
  extends: ExtendsField.pipe(Schema.optionalKey),
  references: Schema.Array(Schema.Unknown).pipe(Schema.optionalKey),
});

/** @hime5 repo-kit.project-inputs.extended-configs */
interface ExtendedConfigs {
  readonly references: boolean;
  readonly specifiers: readonly string[];
}

const extendedOf = (api: API, configPath: string): Option.Option<ExtendedConfigs> =>
  pipe(
    Schema.decodeUnknownOption(RawConfig)(api.readConfigFile(configPath).config),
    Option.map((raw) => ({
      references: Arr.isReadonlyArrayNonEmpty(raw.references ?? []),
      specifiers: Arr.ensure(raw.extends ?? []),
    })),
  );

const isRelative = (specifier: string): boolean =>
  pipe(
    RELATIVE_PREFIXES,
    Arr.some((prefix) => Str.startsWith(prefix)(specifier)),
  );

const resolvedRelative = (
  from: string,
  specifier: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  Effect.gen(function* relativeConfig() {
    const files = yield* RepositoryFiles;
    const candidate = files.resolve(files.dirname(from), specifier);
    const found = yield* files.exists(candidate);
    if (found || Str.endsWith(JSON_SUFFIX)(candidate)) {
      return Option.some(candidate);
    }
    return Option.some(`${candidate}${JSON_SUFFIX}`);
  });

const resolvedPackage = (from: string, specifier: string): Effect.Effect<Option.Option<string>> =>
  Effect.try({
    try: () => createRequire(from).resolve(specifier),
    catch: () => specifier,
  }).pipe(Effect.option);

const realPathOf = (path: string): Effect.Effect<string, never, RepositoryFiles> =>
  Effect.gen(function* realPath() {
    const files = yield* RepositoryFiles;
    return yield* files.realPath(path);
  });

const resolvedExtension = (
  from: string,
  specifier: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> => {
  if (isRelative(specifier)) {
    return resolvedRelative(from, specifier);
  }
  return resolvedPackage(from, specifier).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (found) => realPathOf(found).pipe(Effect.asSome),
      }),
    ),
  );
};

const parentsOf = (
  api: API,
  configPath: string,
): Effect.Effect<Option.Option<readonly string[]>, never, RepositoryFiles> =>
  Effect.gen(function* parents() {
    const extended = extendedOf(api, configPath);
    if (Option.isNone(extended) || extended.value.references) {
      return Option.none();
    }
    const resolved = yield* Effect.forEach(
      extended.value.specifiers,
      (specifier) => resolvedExtension(configPath, specifier),
      { concurrency: 1 },
    );
    return Option.all(resolved);
  });

const isFollowed =
  (seen: ReadonlySet<string>) =>
  (parent: string): boolean =>
    !seen.has(parent) && !Str.includes(DEPENDENCY_SEGMENT)(parent);

const chainFrom =
  (api: API, seen: ReadonlySet<string>) =>
  (configPath: string): Effect.Effect<Option.Option<readonly string[]>, never, RepositoryFiles> =>
    Effect.gen(function* chain() {
      const parents = yield* parentsOf(api, configPath);
      if (Option.isNone(parents)) {
        return Option.none();
      }
      const next = new Set([...seen, configPath]);
      const followed = pipe(parents.value, Arr.filter(isFollowed(next)));
      const chains = yield* Effect.forEach(followed, chainFrom(api, next), { concurrency: 1 });
      return pipe(
        Option.all(chains),
        Option.map((chained) => [configPath, ...Arr.flatten(chained)]),
      );
    });

const ancestorsWithin =
  (files: RepositoryFiles["Service"], root: string) =>
  (file: string): readonly string[] => {
    const directories: string[] = [];
    for (
      let directory = files.dirname(file);
      !Str.startsWith(PARENT_PREFIX)(files.relative(root, directory));
      directory = files.dirname(directory)
    ) {
      directories.push(directory);
      if (directory === root || files.dirname(directory) === directory) {
        break;
      }
    }
    return directories;
  };

const ownProgramFiles = (project: IndexedProject): readonly string[] =>
  pipe(
    project.programFiles,
    Arr.filter((file) => !Str.includes(DEPENDENCY_SEGMENT)(file)),
  );

const dependencyDirectories = (project: IndexedProject): readonly string[] =>
  pipe(
    project.dependencies,
    Arr.map((entry) => entry.installedDirectory),
    Arr.filter((directory) => !Str.includes(DEPENDENCY_SEGMENT)(`${directory}/`)),
  );

const directoryFilesOf =
  (files: RepositoryFiles["Service"]) =>
  (directory: string): readonly string[] =>
    pipe(
      DIRECTORY_FILES,
      Arr.map((name) => files.join(directory, name)),
    );

const listedDirectories = (
  root: string,
  inputs: readonly string[],
  extra: readonly string[],
): Effect.Effect<readonly string[], never, RepositoryFiles> =>
  Effect.gen(function* listDirectories() {
    const files = yield* RepositoryFiles;
    const ancestors = pipe(inputs, Arr.flatMap(ancestorsWithin(files, root)));
    const directories = [...new Set([...ancestors, ...extra])];
    yield* Effect.forEach(directories, (directory) => files.readDirectory(directory), {
      concurrency: LISTING_CONCURRENCY,
      discard: true,
    });
    return pipe(directories, Arr.flatMap(directoryFilesOf(files)));
  });

const programInputsOf = (
  workspace: Workspace,
  chain: readonly string[],
  project: Option.Option<IndexedProject>,
): Effect.Effect<UnitInputs, never, RepositoryFiles> => {
  const programFiles = Option.match(project, { onNone: () => [], onSome: ownProgramFiles });
  const inputs = [...chain, ...programFiles];
  const extra = Option.match(project, { onNone: () => [], onSome: dependencyDirectories });
  return listedDirectories(workspace.root, inputs, extra).pipe(
    Effect.map((directoryFiles) => ({
      files: [...inputs, ...directoryFiles],
      probes: [generatedProbeOf(workspace.root, workspace.generated)],
      fileSet: true,
    })),
  );
};

interface Loaded<Value> {
  readonly value: Option.Option<Value>;
  readonly inputs: Option.Option<UnitInputs>;
}

const loadedWithInputs =
  (workspace: Workspace, configPath: string) =>
  <Value, Failure, Requirements>(
    work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Loaded<Value>, Failure, Requirements | RepositoryFiles> =>
    Effect.gen(function* loadWithInputs() {
      const chain = yield* chainFrom(workspace.compiler.api, new Set())(configPath);
      const loaded = yield* withIndexedProject(workspace)(configPath)((project) =>
        work(project).pipe(Effect.map((value) => ({ value, project }))),
      );
      const project = pipe(
        loaded,
        Option.map((each) => each.project),
      );
      const inputs = yield* Option.match(chain, {
        onNone: () => Effect.succeedNone,
        onSome: (files) => programInputsOf(workspace, files, project).pipe(Effect.asSome),
      });
      const value = pipe(
        loaded,
        Option.map((each) => each.value),
      );
      return { value, inputs };
    });

export const withRecordedProject =
  (workspace: Workspace) =>
  (configPath: string) =>
  <Value, Failure, Requirements>(
    work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Recorded<Option.Option<Value>>, Failure, Requirements | RepositoryFiles> =>
    recordedInputs(loadedWithInputs(workspace, configPath)(work)).pipe(
      Effect.flatMap(({ value: loaded, inputs: recorded }) =>
        Option.match(Option.all([recorded, loaded.inputs]), {
          onNone: () => Effect.succeed({ value: loaded.value, inputs: Option.none() }),
          onSome: (both) =>
            ownInputs(mergeInputs(both)).pipe(
              Effect.map((inputs) => ({ value: loaded.value, inputs: Option.some(inputs) })),
            ),
        }),
      ),
    );
