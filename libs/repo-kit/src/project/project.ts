import { NODE_MODULES_DIRECTORY, TSCONFIG_FILE } from "@r_masseater/glossary";
import { packageJsonAbove } from "@r_masseater/pnpm-files/node";
import { Array as Arr, Effect, Option, Order, String as Str, pipe } from "effect";
import { getLeadingCommentRanges } from "tsrs/ast";
import type { SourceFile } from "tsrs/ast";
import type { API, Checker, ParsedCommandLine, Program } from "tsrs/sync";

import { dependencyEntries, readManifest, workspaceDependencies } from "#/package-dependencies.ts";
import { RepositoryFiles } from "#/repository-files.ts";

import { libraryIndexOf, optionsKeyOf } from "./library-cache.ts";
import { checkedProgramOf, libraryCheckerOf, typeScriptCompiler } from "./programs.ts";
import type { Compiler } from "./programs.ts";
import { resourceAttributes } from "./telemetry.ts";

type DependencyEntries = Effect.Success<ReturnType<typeof dependencyEntries>>;

/** @hime5 repo-kit.project.project */
export interface Project {
  readonly packageName: Option.Option<string>;
  readonly workspaceDependencies: readonly string[];
  readonly program: Program;
  readonly checker: Checker;
  readonly programFiles: readonly string[];
  readonly dependencies: DependencyEntries;
  readonly sourceFiles: readonly SourceFile[];
  readonly indexLibrary: ReturnType<typeof libraryIndexOf>;
}

/** @hime5 repo-kit.project.indexed-project */
export interface IndexedProject extends Project {
  readonly library: Effect.Success<ReturnType<typeof libraryIndexOf>>;
}

/** @hime5 repo-kit.project.package-info */
interface PackageInfo {
  readonly directory: string;
  readonly name: Option.Option<string>;
  readonly workspaceDependencies: readonly string[];
}

/** @hime5 repo-kit.project.config-pathspec */
const CONFIG_PATHSPEC = `:(glob)**/${TSCONFIG_FILE}`;

/** @hime5 repo-kit.project.hidden-prefix */
const HIDDEN_PREFIX = ".";

/** @hime5 repo-kit.project.skipped-directories */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
  NODE_MODULES_DIRECTORY,
  "dist",
  "coverage",
]);

const isVisible = (file: string): boolean =>
  pipe(
    Str.split(file, "/"),
    Arr.every(
      (segment) => !Str.startsWith(HIDDEN_PREFIX)(segment) && !SKIPPED_DIRECTORIES.has(segment),
    ),
  );

export const listConfigFiles = Effect.fn(function* listConfigFiles(
  root: string,
): Effect.fn.Return<readonly string[], never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const listed = yield* files.matchingFiles(root, [CONFIG_PATHSPEC]);
  const visible = pipe(
    listed,
    Arr.filter(isVisible),
    Arr.map((file) => files.join(root, file)),
  );
  return Arr.sort(visible, Order.String);
});

export const parseConfig =
  (api: API) =>
  (configPath: string): Option.Option<ParsedCommandLine> =>
    Option.some(api.parseConfigFile(configPath)).pipe(
      Option.filter((parsed) => Arr.isReadonlyArrayNonEmpty(parsed.fileNames)),
    );

const parsedConfigOf = Effect.fn(function* parsedConfigOf(api: API, configPath: string) {
  const files = yield* RepositoryFiles;
  if (!(yield* files.exists(configPath))) {
    return Option.none<ParsedCommandLine>();
  }
  const read = yield* Effect.sync(() => api.readConfigFile(configPath));
  const error = Option.fromUndefinedOr(read.error);
  if (Option.isSome(error)) {
    return yield* Effect.die(new Error(error.value.text));
  }
  return parseConfig(api)(configPath);
});

/** @hime5 repo-kit.project.parent-segment */
const PARENT_SEGMENT = "..";

const nearestPackageDirectory = Effect.fn(function* nearestPackageDirectory(
  directory: string,
  root: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  return pipe(
    packageJsonAbove(directory),
    Option.map((manifest) => files.dirname(manifest)),
    Option.filter((found) => !Str.startsWith(PARENT_SEGMENT)(files.relative(root, found))),
    Option.getOrElse(() => root),
  );
});

export const packageDirectoryOf =
  (root: string) =>
  (directory: string): Effect.Effect<string, never, RepositoryFiles> =>
    nearestPackageDirectory(directory, root);

const packageInfoOf = Effect.fn(function* packageInfoOf(configPath: string, root: string) {
  const files = yield* RepositoryFiles;
  const directory = yield* nearestPackageDirectory(files.dirname(configPath), root);
  const manifest = yield* readManifest(directory);
  return {
    directory,
    name: manifest.pipe(Option.flatMap((found) => Option.fromUndefinedOr(found.name))),
    workspaceDependencies: manifest.pipe(
      Option.map(workspaceDependencies),
      Option.getOrElse(() => []),
    ),
  } satisfies PackageInfo;
});

/** @hime5 repo-kit.project.no-check-comment */
const NO_CHECK_COMMENT = /^\/\/\/?\s*@(?<name>[^\s:]+)(?:(?:[^\S\r\n]|:).*)?$/u;

/** @hime5 repo-kit.project.no-check-pragma */
const NO_CHECK_PRAGMA = "ts-nocheck";

/** @hime5 repo-kit.project.file-start */
const FILE_START = 0;

const isNoCheckComment = (comment: string): boolean =>
  pipe(
    NO_CHECK_COMMENT.exec(comment),
    Option.fromNullishOr,
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.exists((groups) => groups["name"] === NO_CHECK_PRAGMA),
  );

const skipsTypeChecking = (sourceFile: SourceFile): boolean =>
  pipe(
    getLeadingCommentRanges(sourceFile.text, FILE_START) ?? [],
    Arr.some((range) => isNoCheckComment(Str.slice(range.pos, range.end)(sourceFile.text))),
  );

const projectSourceFiles =
  (program: Project["program"], programFiles: readonly string[]) =>
  (fileNames: readonly string[], generated: readonly string[]): readonly SourceFile[] => {
    const projectFiles: ReadonlySet<string> = new Set(
      pipe(
        fileNames,
        Arr.filter((fileName) => !generated.includes(fileName)),
      ),
    );
    return pipe(
      programFiles,
      Arr.filter((fileName) => projectFiles.has(fileName)),
      Arr.flatMap((fileName) =>
        Option.toArray(Option.fromUndefinedOr(program.getSourceFile(fileName))),
      ),
      Arr.filter((sourceFile) => !sourceFile.isDeclarationFile && !skipsTypeChecking(sourceFile)),
    );
  };

/** @hime5 repo-kit.project.build-project-input */
interface BuildProjectInput {
  readonly parsed: ParsedCommandLine;
  readonly info: PackageInfo;
  readonly configPath: string;
}

const buildProject = Effect.fn(function* buildProject(
  { compiler, generated, root, marker }: Workspace,
  { parsed, info, configPath }: BuildProjectInput,
) {
  const entries = yield* dependencyEntries(info.directory);
  const { program, checker } = yield* checkedProgramOf(compiler, { root, marker })(
    parsed,
    entries,
    configPath,
  );
  const options = yield* optionsKeyOf(parsed.options);
  const programFiles = program.getSourceFileNames();
  return {
    packageName: info.name,
    workspaceDependencies: info.workspaceDependencies,
    program,
    checker,
    programFiles,
    dependencies: entries,
    sourceFiles: projectSourceFiles(program, programFiles)(parsed.fileNames, generated),
    indexLibrary: libraryIndexOf(
      { cache: compiler.libraries, root, options },
      entries,
      libraryCheckerOf(compiler.api, parsed.options, entries),
    ),
  } satisfies Project;
});

/** @hime5 repo-kit.project.workspace */
export interface Workspace {
  readonly compiler: Compiler;
  readonly root: string;
  readonly generated: readonly string[];
  readonly marker: string;
}

const loadProject = Effect.fn(function* loadProject(workspace: Workspace, configPath: string) {
  const { compiler, root } = workspace;
  const parsed = yield* parsedConfigOf(compiler.api, configPath);
  if (Option.isNone(parsed)) {
    return Option.none<Project>();
  }
  const info = yield* packageInfoOf(configPath, root);
  const project = yield* buildProject(workspace, { parsed: parsed.value, info, configPath });
  const resources = yield* resourceAttributes(compiler.api);
  yield* Effect.annotateCurrentSpan({
    ...resources,
    "msch.project.config": configPath,
    "msch.project.program_files": project.programFiles.length,
    "msch.project.source_files": project.sourceFiles.length,
  });
  return Option.some(project);
});

const releaseProject =
  (relay: Compiler["relay"]) =>
  (project: Project): Effect.Effect<void> =>
    Effect.sync(() => {
      relay.hold(project.program);
    });

export const openWorkspace = Effect.fn(function* openWorkspace(root: string, marker: string) {
  const files = yield* RepositoryFiles;
  const compiler = yield* typeScriptCompiler;
  const generated = yield* files.generatedFiles(root);
  const workspace: Workspace = { compiler, root, generated, marker };
  return workspace;
});

export const withProject =
  (workspace: Workspace) =>
  (configPath: string) =>
  <Value, Failure, Requirements>(
    work: (project: Project) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Option.Option<Value>, Failure, Requirements | RepositoryFiles> =>
    Effect.acquireUseRelease(
      loadProject(workspace, configPath),
      (loaded) =>
        Option.match(loaded, {
          onNone: () => Effect.succeedNone,
          onSome: (project) => work(project).pipe(Effect.asSome),
        }),
      (loaded) =>
        Option.match(loaded, {
          onNone: () => Effect.void,
          onSome: releaseProject(workspace.compiler.relay),
        }),
    );

export const withIndexedProject =
  (workspace: Workspace) =>
  (configPath: string) =>
  <Value, Failure, Requirements>(
    work: (project: IndexedProject) => Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Option.Option<Value>, Failure, Requirements | RepositoryFiles> =>
    withProject(workspace)(configPath)((project) =>
      project.indexLibrary.pipe(Effect.flatMap((library) => work({ ...project, library }))),
    );

export const mentions =
  (needle: string) =>
  ({ api }: Compiler): ((configPath: string) => Effect.Effect<boolean, never, RepositoryFiles>) =>
    Effect.fn(function* mentionsNeedle(
      configPath: string,
    ): Effect.fn.Return<boolean, never, RepositoryFiles> {
      const files = yield* RepositoryFiles;
      const parsed = yield* parsedConfigOf(api, configPath);
      const fileNames = Option.match(parsed, {
        onNone: (): readonly string[] => [],
        onSome: (config): readonly string[] => config.fileNames,
      });
      const texts = yield* Effect.forEach(fileNames, (fileName) => files.readFile(fileName), {
        concurrency: 1,
      });
      const includesNeedle = Str.includes(needle);
      return pipe(
        texts,
        Arr.some((text) => Option.exists(text, includesNeedle)),
      );
    });
