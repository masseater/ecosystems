import { problemAtPosition } from "@r_masseater/repo-kit/problem";
import type { Problem, RuleName } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { pluginsIn } from "#/shared/workspace/index.ts";

import { enumerationSignals } from "./enumeration-signals.ts";
import type { Signal } from "./enumeration-signals.ts";

const RULE: RuleName = "skill-enumeration";
const FIRST = 1;
const CONCURRENCY = 16;
const DOCUMENT_FILE = /\.(?:md|ts|tsx)$/u;

const position = problemAtPosition(RULE);

const problemsIn = Effect.fn("problemsIn")(function* problemsIn(
  root: string,
  name: string,
  entities: readonly string[],
) {
  const files = yield* RepositoryFiles;
  const file = files.join(root, name);
  const text = yield* files.readFile(file);
  return pipe(
    text,
    Option.map((source) => enumerationSignals(entities)(name, source)),
    Option.getOrElse((): readonly Signal[] => []),
    Arr.map(({ line, reason }): Problem => position(file, { line, column: FIRST }, reason)),
  );
});

/** @internal */
export const checkSkillEnumerations = Effect.fn("checkSkillEnumerations")(
  function* checkSkillEnumerations(root: string) {
    const files = yield* RepositoryFiles;
    const plugins = yield* pluginsIn(root);
    const entities = Arr.dedupe(
      pipe(
        plugins,
        Arr.flatMap(({ name, skills }) => [
          name,
          ...pipe(
            skills,
            Arr.map((skill) => skill.name),
          ),
        ]),
      ),
    );
    if (!Arr.isReadonlyArrayNonEmpty(entities)) {
      return [];
    }
    const listed = yield* files.listedFiles(root);
    const documents = pipe(
      listed,
      Arr.filter((name) => DOCUMENT_FILE.test(name)),
    );
    const found = yield* Effect.forEach(documents, (name) => problemsIn(root, name, entities), {
      concurrency: CONCURRENCY,
    });
    return Arr.flatten(found);
  },
);
