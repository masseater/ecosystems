import { PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { Array as Arr, Clock, Effect, Option, String as Str, pipe } from "effect";

import { isInstalledPath } from "#/installed-segment.ts";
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
type CompilerApi = Workspace["compiler"]["api"];
type Program = IndexedProject["program"];

/** @hime5 repo-kit.project-inputs.parent-prefix */
const PARENT_PREFIX = "..";

/** @hime5 repo-kit.project-inputs.listing-concurrency */
const LISTING_CONCURRENCY = 16;

/** @hime5 repo-kit.project-inputs.directory-files */
const DIRECTORY_FILES = [PACKAGE_JSON_FILE, ".gitattributes"] as const;

/** @hime5 repo-kit.project-inputs.file-not-found-diagnostic */
const FILE_NOT_FOUND_DIAGNOSTIC = 6053;

/** @hime5 repo-kit.project-inputs.circular-config-diagnostic */
const CIRCULAR_CONFIG_DIAGNOSTIC = 18_000;

const unreadableConfig = (api: CompilerApi, files: readonly string[]): boolean =>
  pipe(
    files,
    Arr.some((file) => Option.isSome(Option.fromUndefinedOr(api.readConfigFile(file).error))),
  );

const unresolvedConfig = (diagnostics: readonly { readonly code: number }[]): boolean =>
  pipe(
    diagnostics,
    Arr.some(
      ({ code }) => code === FILE_NOT_FOUND_DIAGNOSTIC || code === CIRCULAR_CONFIG_DIAGNOSTIC,
    ),
  );

const configFilesFrom = (
  api: CompilerApi,
  all: readonly string[],
  diagnostics: readonly { readonly code: number }[],
): Option.Option<readonly string[]> => {
  if (
    Arr.isReadonlyArrayEmpty(all) ||
    unreadableConfig(api, all) ||
    unresolvedConfig(diagnostics)
  ) {
    return Option.none();
  }
  return Option.some(all);
};

const configFilesFromProgram = (
  api: CompilerApi,
  program: Program,
): Option.Option<readonly string[]> => {
  const all = program.getConfigFileNames();
  const parsed = program.getProject().parsedCommandLine;
  const diagnostics = [...parsed.errors, ...program.getConfigFileParsingDiagnostics()];
  const references = Arr.isReadonlyArrayNonEmpty(parsed.projectReferences ?? []);
  if (references) {
    return Option.none();
  }
  return configFilesFrom(api, all, diagnostics);
};

/** @hime5 repo-kit.project-inputs.config-scope */
interface ConfigScope {
  readonly chain: readonly string[];
  readonly configs: readonly string[];
}

const configScopeOf = (all: readonly string[]): ConfigScope => ({
  chain: pipe(
    all,
    Arr.filter((file) => !isInstalledPath(file)),
  ),
  configs: all,
});

const configFilesOf = (api: CompilerApi, program: Program): Option.Option<ConfigScope> =>
  pipe(configFilesFromProgram(api, program), Option.map(configScopeOf));

const configFilesWithoutProject = Effect.fn(function* configFilesWithoutProject(
  api: CompilerApi,
  configPath: string,
) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() => api.createSnapshot({ openProjects: [configPath] })),
    (snapshot) => {
      const project = Option.fromUndefinedOr(snapshot.getConfiguredProject(configPath));
      if (Option.isNone(project)) {
        return Effect.succeed(Option.none<readonly string[]>());
      }
      return Effect.succeed(configFilesFromProgram(api, project.value.program));
    },
    (snapshot) =>
      Effect.sync(() => {
        snapshot.dispose();
      }),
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
    Arr.filter((file) => !isInstalledPath(file)),
  );

const dependencyDirectories = (project: IndexedProject): readonly string[] =>
  pipe(
    project.dependencies,
    Arr.map((entry) => entry.installedDirectory),
    Arr.filter((directory) => !isInstalledPath(directory)),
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
    const loaded = yield* withIndexedProject(workspace)(configPath)((project) =>
      work(project).pipe(
        Effect.map((value) => ({
          value,
          project,
          configFiles: configFilesOf(api, project.program),
        })),
      ),
    );
    const configFiles = yield* Option.match(loaded, {
      onNone: () =>
        pipe(configFilesWithoutProject(api, configPath), Effect.map(Option.map(configScopeOf))),
      onSome: (each) => Effect.succeed(each.configFiles),
    });
    const chain = pipe(
      configFiles,
      Option.map(({ chain: own }) => own),
    );
    const configs = pipe(
      configFiles,
      Option.map(({ configs: all }) => all),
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
