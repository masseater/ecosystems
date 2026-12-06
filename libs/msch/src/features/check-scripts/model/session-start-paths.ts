import { Array as Arr, Effect, Option, pipe } from "effect";

import { problemAtPosition } from "#/shared/lib/problem.ts";
import type { Position, RuleName } from "#/shared/lib/problem.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

import { sessionStartScripts } from "./shell-scripts.ts";

const REPOSITORY_PATH = /(?<![\w$./-])\.(?:github|claude|agents|cargo)\/[\w./-]*[\w-]/gu;
const RULE: RuleName = "session-start-path";
const READ_CONCURRENCY = 16;

interface Mention extends Position {
  readonly path: string;
}

const mentionsIn = (source: string): readonly Mention[] =>
  pipe(
    source.split("\n"),
    Arr.flatMap((text, index) =>
      pipe(
        [...text.matchAll(REPOSITORY_PATH)],
        Arr.map((match) => ({ path: match[0], line: index + 1, column: match.index + 1 })),
      ),
    ),
  );

/** @internal */
export const checkSessionStartPaths = Effect.fn("checkSessionStartPaths")(
  function* checkSessionStartPaths(root: string) {
    const files = yield* RepositoryFiles;
    const scripts = yield* sessionStartScripts(root);
    const found = yield* Effect.forEach(
      scripts,
      Effect.fnUntraced(function* missingIn(name: string) {
        const file = files.join(root, name);
        const source = yield* files.readFile(file);
        const mentions = pipe(
          source,
          Option.map(mentionsIn),
          Option.getOrElse((): readonly Mention[] => []),
        );
        const missing = yield* Effect.filter(
          mentions,
          ({ path }) => Effect.map(files.exists(files.join(root, path)), (exists) => !exists),
          { concurrency: READ_CONCURRENCY },
        );
        return pipe(
          missing,
          Arr.map(({ path, line, column }) =>
            problemAtPosition(RULE)(
              file,
              { line, column },
              `names ${path}, which is not in the repository. The SessionStart hook stops at this line when a container is built, so later steps never run. Point it at the file's current path.`,
            ),
          ),
        );
      }),
      { concurrency: READ_CONCURRENCY },
    );
    return Arr.flatten(found);
  },
);
