import { createRequire } from "node:module";

import { JSON_EXTENSION, PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { Array as Arr, Clock, Effect, Option, Schema, String as Str, pipe } from "effect";
import type { API } from "tsrs/sync";

import { withIndexedProject } from "#/project/index.ts";
import { RepositoryFiles } from "#/repository-files.ts";

import { changedDirectories } from "./changed-directories.ts";
import { includeProbes } from "./include-scopes.ts";
import type { IncludeScope } from "./include-scopes.ts";
import { answerOf, generatedProbeOf, ownInputs, recordedInputs } from "./recorded-files.ts";
import type { Recorded } from "./recorded-files.ts";
import { PROBE_KIND, mergeInputs } from "./unit-inputs.ts";
import type { Probe, UnitInputs } from "./unit-inputs.ts";

type IndexedProject = Parameters<
  Parameters<ReturnType<ReturnType<typeof withIndexedProject>>>[0]
>[0];
type Workspace = Parameters<typeof withIndexedProject>[0];

/** @hime5 repo-kit.project-inputs.dependency-segment */
const DEPENDENCY_SEGMENT = "/node_modules/";

/** @hime5 repo-kit.project-inputs.relative-prefixes */
const RELATIVE_PREFIXES = ["./", "../", "/"] as const;

/** @hime5 repo-kit.project-inputs.parent-prefix */
const PARENT_PREFIX = "..";

/** @hime5 repo-kit.project-inputs.listing-concurrency */
const LISTING_CONCURRENCY = 16;

/** @hime5 repo-kit.project-inputs.directory-files */
const DIRECTORY_FILES = [PACKAGE_JSON_FILE, ".gitattributes"] as const;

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

const resolvedRelative = Effect.fn(function* resolvedRelative(
  from: string,
  specifier: string,
): Effect.fn.Return<Option.Option<string>, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const candidate = files.resolve(files.dirname(from), specifier);
  const found = yield* files.exists(candidate);
  if (found || Str.endsWith(JSON_EXTENSION)(candidate)) {
    return Option.some(candidate);
  }
  return Option.some(`${candidate}${JSON_EXTENSION}`);
});

const resolvedPackage = (from: string, specifier: string): Effect.Effect<Option.Option<string>> =>
  Effect.try({
    try: () => createRequire(from).resolve(specifier),
    catch: () => specifier,
  }).pipe(Effect.option);

const realPathOf = Effect.fn(function* realPathOf(
  path: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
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

const parentsOf = Effect.fn(function* parentsOf(
  api: API,
  configPath: string,
): Effect.fn.Return<Option.Option<readonly string[]>, never, RepositoryFiles> {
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
  (seen: ReadonlySet<string>, dependencies: boolean) =>
  (parent: string): boolean =>
    !seen.has(parent) && (dependencies || !Str.includes(DEPENDENCY_SEGMENT)(parent));

const chainFrom = (
  api: API,
  seen: ReadonlySet<string>,
  dependencies: boolean,
): ((
  configPath: string,
) => Effect.Effect<Option.Option<readonly string[]>, never, RepositoryFiles>) =>
  Effect.fn(function* chain(
    configPath: string,
  ): Effect.fn.Return<Option.Option<readonly string[]>, never, RepositoryFiles> {
    const parents = yield* parentsOf(api, configPath);
    if (Option.isNone(parents)) {
      return Option.none();
    }
    const next = new Set([...seen, configPath]);
    const followed = pipe(parents.value, Arr.filter(isFollowed(next, dependencies)));
    const chains = yield* Effect.forEach(followed, chainFrom(api, next, dependencies), {
      concurrency: 1,
    });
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

/** @hime5 repo-kit.project-inputs.program-scope */
interface ProgramScope {
  readonly started: number;
  readonly configPath: string;
  readonly chain: readonly string[];
  readonly configs: Option.Option<readonly string[]>;
  readonly programFiles: readonly string[];
  readonly extra: readonly string[];
}

const entriesProbe =
  (files: RepositoryFiles["Service"]) =>
  (directory: string): Effect.Effect<Probe> => {
    const asked = { kind: PROBE_KIND.entries, path: directory };
    return answerOf(files)(asked).pipe(Effect.map((answer) => ({ ...asked, answer })));
  };

/** @hime5 repo-kit.project-inputs.no-scope */
const NO_SCOPE: IncludeScope = { probes: [], directories: [] };

/** @hime5 repo-kit.project-inputs.none-changed */
const NONE_CHANGED = 0;

const programInputsOf = Effect.fn(function* programInputsOf(
  workspace: Workspace,
  scope: ProgramScope,
): Effect.fn.Return<Option.Option<UnitInputs>, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const inputs = [...scope.chain, ...scope.programFiles];
  const ancestors = pipe(inputs, Arr.flatMap(ancestorsWithin(files, workspace.root)));
  const directories = [...new Set([...ancestors, ...scope.extra])];
  const entries = yield* Effect.forEach(directories, entriesProbe(files), {
    concurrency: LISTING_CONCURRENCY,
  });
  const included = yield* Option.match(scope.configs, {
    onNone: () => Effect.succeedNone,
    onSome: (configs) => includeProbes(workspace.compiler.api, scope.configPath, configs),
  });
  const directoryFiles = pipe(directories, Arr.flatMap(directoryFilesOf(files)));
  const { probes, directories: walked } = Option.getOrElse(included, () => NO_SCOPE);
  const changed = yield* changedDirectories(scope.started, [...directories, ...walked]);
  return Option.liftPredicate(
    {
      files: [...inputs, ...directoryFiles],
      probes: [generatedProbeOf(workspace.root, workspace.generated), ...entries, ...probes],
      fileSet: Option.isNone(included),
    },
    () => changed.size === NONE_CHANGED,
  );
});

interface Loaded<Value> {
  readonly value: Option.Option<Value>;
  readonly scope: Option.Option<ProgramScope>;
}

const scopeOf =
  (started: number, configPath: string, project: Option.Option<IndexedProject>) =>
  (chain: readonly string[], configs: Option.Option<readonly string[]>): ProgramScope => ({
    started,
    configPath,
    chain,
    configs,
    programFiles: Option.match(project, { onNone: () => [], onSome: ownProgramFiles }),
    extra: Option.match(project, { onNone: () => [], onSome: dependencyDirectories }),
  });

const loadedWithInputs = (
  workspace: Workspace,
  configPath: string,
): (<Value, Failure, Requirements>(
  work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
) => Effect.Effect<Loaded<Value>, Failure, Requirements | RepositoryFiles>) =>
  Effect.fn(function* loadWithInputs<Value, Failure, Requirements>(
    work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.fn.Return<Loaded<Value>, Failure, Requirements | RepositoryFiles> {
    const { api } = workspace.compiler;
    const started = yield* Clock.currentTimeMillis;
    const chain = yield* chainFrom(api, new Set(), false)(configPath);
    const configs = yield* chainFrom(api, new Set(), true)(configPath);
    const loaded = yield* withIndexedProject(workspace)(configPath)((project) =>
      work(project).pipe(Effect.map((value) => ({ value, project }))),
    );
    const project = pipe(
      loaded,
      Option.map((each) => each.project),
    );
    const scope = pipe(
      chain,
      Option.map((own) => scopeOf(started, configPath, project)(own, configs)),
    );
    const value = pipe(
      loaded,
      Option.map((each) => each.value),
    );
    return { value, scope };
  });

export const withRecordedProject =
  (workspace: Workspace) =>
  (configPath: string) =>
  <Value, Failure, Requirements>(
    work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Recorded<Option.Option<Value>>, Failure, Requirements | RepositoryFiles> =>
    recordedInputs(loadedWithInputs(workspace, configPath)(work)).pipe(
      Effect.flatMap(({ value: loaded, inputs: recorded }) =>
        Option.match(Option.all([recorded, loaded.scope]), {
          onNone: () => Effect.succeed({ value: loaded.value, inputs: Option.none() }),
          onSome: ([own, scope]) =>
            programInputsOf(workspace, scope).pipe(
              Effect.flatMap(
                Option.match({
                  onNone: () => Effect.succeedNone,
                  onSome: (program) => ownInputs(mergeInputs([own, program])).pipe(Effect.asSome),
                }),
              ),
              Effect.map((inputs) => ({ value: loaded.value, inputs })),
            ),
        }),
      ),
    );
