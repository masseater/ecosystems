import { Array as Arr, Effect, pipe } from "effect";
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

const programRelay = (): ProgramRelay => {
  const held: Program[] = [];
  const drop = (): void => {
    for (const program of held.splice(FIRST_HELD)) {
      program.dispose();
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

export const checkedProgramOf = (
  { api, libraries, relay }: Compiler,
  { root, marker }: ProgramPlace,
): ((
  parsed: ParsedCommandLine,
  entries: readonly DependencyEntry[],
) => Effect.Effect<CheckedProgram, never, RepositoryFiles>) =>
  Effect.fn(function* checkedProgram(
    parsed: ParsedCommandLine,
    entries: readonly DependencyEntry[],
  ): Effect.fn.Return<CheckedProgram, never, RepositoryFiles> {
    const roots = yield* markedEntries({ cache: libraries, root, marker }, entries);
    const program = yield* Effect.sync(() =>
      api.createProgram([...parsed.fileNames, ...declarationsOf(roots)], {
        ...parsed.options,
        noEmit: true,
      }),
    ).pipe(Effect.withSpan("createProgram"));
    relay.drop();
    return { program, checker: memoizedChecker(api, program.getProject().checker) };
  });
