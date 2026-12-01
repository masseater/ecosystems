import { Array as Arr, Effect, Option, pipe } from "effect";

import {
  keyName,
  propertyValue,
  runTasksIn,
  stringsIn,
  workspaceConfigOf,
  workspaceDirectories,
} from "#/entities/workspace/index.ts";
import type { FoundString, RunTask } from "#/entities/workspace/index.ts";
import type { Problem, RuleName } from "#/shared/lib/problem.ts";
import { positionOf } from "#/shared/lib/text-position.ts";

const RULE: RuleName = "tested-verify";
const READ_CONCURRENCY = 8;
const VERIFY = "verify";
const TESTS: ReadonlySet<string> = new Set(["test", "cargo-test"]);
const RUNS_TESTS = /\b(?:vp|cargo) test\b/u;

interface Edge {
  readonly to: string;
  readonly at: FoundString;
}

const edgesOf = (task: RunTask): readonly Edge[] =>
  pipe(
    Option.toArray(propertyValue("dependsOn")(task.value)),
    Arr.flatMap(stringsIn),
    Arr.map((at) => ({ to: at.text, at })),
  );

const runsTests = (task: RunTask): boolean =>
  TESTS.has(keyName(task.key)) ||
  pipe(
    propertyValue("command")(task.value),
    Option.getOrElse(() => task.value),
    stringsIn,
    Arr.some(({ text }) => RUNS_TESTS.test(text)),
  );

const testedEdges = (tasks: readonly RunTask[]): readonly Edge[] => {
  const byName = new Map(Arr.map(tasks, (task) => [keyName(task.key), task] as const));
  const seen = new Set<string>();
  const found: Edge[] = [];
  const pending = [VERIFY];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    const task = byName.get(name);
    if (!seen.has(name) && task !== undefined) {
      seen.add(name);
      for (const edge of edgesOf(task)) {
        const target = byName.get(edge.to);
        if (TESTS.has(edge.to) || (target !== undefined && runsTests(target))) {
          found.push(edge);
        } else {
          pending.push(edge.to);
        }
      }
    }
  }
  return found;
};

const problemsIn = Effect.fn("problemsIn")(function* problemsIn(root: string, directory: string) {
  const config = yield* workspaceConfigOf(root, directory);
  return pipe(
    Option.toArray(config),
    Arr.flatMap(({ file, source, program }) =>
      pipe(
        testedEdges(runTasksIn(program)),
        Arr.map(({ to, at }): Problem => ({
          file,
          ...positionOf(source)(at.start),
          rule: RULE,
          message: `The verify task of ${directory} runs tests through ${to}. verify is what the pre-push hook runs, and tests run in CI through the root ci task, which runs the test and cargo-test tasks of every workspace. Move them into this workspace's test or cargo-test task, and take them out of verify.`,
        })),
      ),
    ),
  );
});

/** @internal */
export const checkTestedVerify = Effect.fn("checkTestedVerify")(function* checkTestedVerify(
  root: string,
) {
  const directories = yield* workspaceDirectories(root);
  const found = yield* Effect.forEach(directories, (directory) => problemsIn(root, directory), {
    concurrency: READ_CONCURRENCY,
  });
  return Arr.flatten(found);
});
