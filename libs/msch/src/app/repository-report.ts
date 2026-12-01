import { Effect } from "effect";
import type { Stdio } from "effect";

import { sortProblems } from "#/shared/lib/problem.ts";
import type { RepositoryFiles } from "#/shared/lib/repository-files.ts";

import { checkAll } from "./all-checks.ts";
import { writeJsonProblems, writeProblems } from "./output.ts";

type Checked = ReturnType<typeof checkAll>;
type JsonWritten = ReturnType<typeof writeJsonProblems>;

/** @internal */
export const writeJson: (
  root: string,
) => Effect.Effect<
  Effect.Success<JsonWritten>,
  Effect.Error<Checked | JsonWritten>,
  Effect.Services<Checked | JsonWritten>
> = Effect.fn("writeJson")(function* writeJson(root: string) {
  const found = yield* checkAll(root);
  return yield* writeJsonProblems(sortProblems(found));
});

/** @internal */
export const reportProblemCount: (
  root: string,
) => Effect.Effect<
  number,
  Effect.Error<Checked>,
  Effect.Services<Checked> | RepositoryFiles | Stdio.Stdio
> = Effect.fn("reportProblemCount")(function* reportProblemCount(root: string) {
  const found = yield* checkAll(root);
  const problems = sortProblems(found);
  yield* writeProblems(root)(problems);
  return problems.length;
});
