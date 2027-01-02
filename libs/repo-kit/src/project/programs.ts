import { Array as Arr, Effect, Option, Schema, pipe } from "effect";
import type { Scope } from "effect";
import { API } from "tsrs/sync";
import type { Checker, ParsedCommandLine, Program } from "tsrs/sync";

import type { DependencyEntry } from "#/dependency-entry.ts";
import type { RepositoryFiles } from "#/repository-files.ts";

import { libraryCache } from "./library-cache.ts";
import type { LibraryCache } from "./library-cache.ts";
import { markedEntries } from "./marked-dependencies.ts";
import { memoizedChecker } from "./memo-checker.ts";

/** @hime5 repo-kit.programs.first-held */
const FIRST_HELD = 0;

/** @hime5 repo-kit.programs.raw-config */
const RawConfig = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 repo-kit.programs.virtual-config-json */
const VirtualConfigJson = Schema.fromJsonString(RawConfig);

/** @hime5 repo-kit.programs.snapshots */
const SNAPSHOTS = new WeakMap<Program, { readonly dispose: () => void }>();

/** @hime5 repo-kit.programs.program-relay */
export interface ProgramRelay {
  readonly hold: (program: Program) => void;
  readonly drop: () => void;
}

/** @hime5 repo-kit.programs.compiler */
export interface Compiler {
  readonly api: API;
  readonly libraries: LibraryCache;
  readonly relay: ProgramRelay;
}

/** @hime5 repo-kit.programs.program-place */
export interface ProgramPlace {
  readonly root: string;
  readonly marker: string;
}

/** @hime5 repo-kit.programs.checked-program */
export interface CheckedProgram {
  readonly program: Program;
  readonly checker: Checker;
}

/** @hime5 repo-kit.programs.configured-program-input */
interface ConfiguredProgramInput {
  readonly api: API;
  readonly configPath: string;
  readonly parsed: ParsedCommandLine;
  readonly roots: readonly DependencyEntry[];
}

const programRelay = (): ProgramRelay => {
  const held: Program[] = [];
  const drop = (): void => {
    for (const program of held.splice(FIRST_HELD)) {
      const snapshot = Option.fromUndefinedOr(SNAPSHOTS.get(program));
      if (Option.isNone(snapshot)) {
        program.dispose();
      } else {
        SNAPSHOTS.delete(program);
        snapshot.value.dispose();
      }
    }
  };
  return {
    hold: (program): void => {
      drop();
      held.push(program);
    },
    drop,
  };
};

/** @hime5 repo-kit.programs.typescript-compiler */
export const typeScriptCompiler = Effect.acquireRelease(
  Effect.sync((): Compiler => ({
    api: new API({ collectTiming: true }),
    libraries: libraryCache(),
    relay: programRelay(),
  })),
  ({ api, relay }) =>
    Effect.sync(() => {
      relay.drop();
      api.close();
    }),
);

const declarationsOf = (entries: readonly DependencyEntry[]): readonly string[] =>
  pipe(
    entries,
    Arr.map((entry) => entry.declarationsPath),
  );

export const libraryCheckerOf = (
  api: API,
  options: ParsedCommandLine["options"],
  entries: readonly DependencyEntry[],
): Effect.Effect<Checker, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => api.createProgram(declarationsOf(entries), { ...options, noEmit: true })),
    (program) =>
      Effect.sync(() => {
        program.dispose();
      }),
  ).pipe(Effect.map((program) => memoizedChecker(api, program.getProject().checker)));

const configuredConfigTextOf = Effect.fn(function* configuredConfigTextOf(
  input: ConfiguredProgramInput,
) {
  const { api, configPath, parsed, roots } = input;
  const raw = pipe(
    Schema.decodeUnknownOption(RawConfig)(api.readConfigFile(configPath).config),
    Option.getOrElse((): Record<string, unknown> => ({})),
  );
  const configuredConfig = {
    ...raw,
    files: [...parsed.fileNames, ...declarationsOf(roots)],
  };
  return yield* Schema.encodeEffect(VirtualConfigJson)(configuredConfig).pipe(Effect.orDie);
});

const snapshotProgramOf = (api: API, configPath: string, text: string): Effect.Effect<Program> =>
  Effect.sync(() =>
    api.createSnapshot({
      openProjects: [configPath],
      fileSystem: { kind: "layer", files: { [configPath]: text } },
    }),
  ).pipe(
    Effect.withSpan("createProgram"),
    Effect.flatMap((snapshot) => {
      const project = Option.fromUndefinedOr(snapshot.getConfiguredProject(configPath));
      if (Option.isNone(project)) {
        return Effect.sync(() => {
          snapshot.dispose();
        }).pipe(Effect.andThen(Effect.die(`cannot open ${configPath}`)));
      }
      const { program } = project.value;
      SNAPSHOTS.set(program, snapshot);
      return Effect.succeed(program);
    }),
  );

const openConfiguredProgram = Effect.fn(function* openConfiguredProgram(
  input: ConfiguredProgramInput,
) {
  const text = yield* configuredConfigTextOf(input);
  return yield* snapshotProgramOf(input.api, input.configPath, text);
});

export const checkedProgramOf = (
  { api, libraries, relay }: Compiler,
  { root, marker }: ProgramPlace,
): ((
  parsed: ParsedCommandLine,
  entries: readonly DependencyEntry[],
  configPath: string,
) => Effect.Effect<CheckedProgram, never, RepositoryFiles>) =>
  Effect.fn(function* checkedProgram(
    parsed: ParsedCommandLine,
    entries: readonly DependencyEntry[],
    configPath: string,
  ): Effect.fn.Return<CheckedProgram, never, RepositoryFiles> {
    const roots = yield* markedEntries({ cache: libraries, root, marker }, entries);
    const program = yield* openConfiguredProgram({ api, configPath, parsed, roots });
    relay.drop();
    return { program, checker: memoizedChecker(api, program.getProject().checker) };
  });
