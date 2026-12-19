import { Array as Arr, Option, String as Str, pipe } from "effect";

import { programOf } from "#/shell-commands/launch.ts";
import type { Simple } from "#/shell-commands/types.ts";

/** @hime5 node-repo.shell-commands.find.finder */
const FINDER = "find";
/** @hime5 node-repo.shell-commands.find.find-delete */
const FIND_DELETE = "-delete";
/** @hime5 node-repo.shell-commands.find.find-runners */
const FIND_RUNNERS: ReadonlySet<string> = new Set(["-exec", "-execdir", "-ok", "-okdir"]);
/** @hime5 node-repo.shell-commands.find.find-path-tests */
const FIND_PATH_TESTS: ReadonlySet<string> = new Set(["-path", "-wholename", "-ipath"]);
/** @hime5 node-repo.shell-commands.find.find-ends */
const FIND_ENDS: ReadonlySet<string> = new Set([";", "+"]);
/** @hime5 node-repo.shell-commands.find.found */
const FOUND = "{}";
/** @hime5 node-repo.shell-commands.find.remover */
const REMOVER = "rm";
/** @hime5 node-repo.shell-commands.find.current-directory */
const CURRENT_DIRECTORY = ".";
/** @hime5 node-repo.shell-commands.find.next */
const NEXT = 1;

const isFindExpression = (arg: string): boolean =>
  Str.startsWith("-")(arg) || arg === "(" || arg === "!";

const testedPaths = (args: readonly string[]): readonly string[] =>
  pipe(
    args,
    Arr.flatMap((arg, at) => {
      if (FIND_PATH_TESTS.has(arg)) {
        return Option.toArray(Arr.get(args, at + NEXT));
      }
      return [];
    }),
  );

const replacedFound =
  (starts: readonly string[]) =>
  (word: string): readonly string[] => {
    if (word === FOUND) {
      return starts;
    }
    return [word];
  };

const deletedBy = (args: readonly string[], starts: readonly string[]): readonly Simple[] => {
  if (Arr.contains(args, FIND_DELETE)) {
    return [{ words: [REMOVER, ...starts], redirectTargets: [] }];
  }
  return [];
};

const startsOf = (args: readonly string[]): readonly string[] => {
  const starts = Arr.takeWhile(args, (arg) => !isFindExpression(arg));
  if (Arr.isReadonlyArrayNonEmpty(starts)) {
    return [...starts, ...testedPaths(args)];
  }
  return [CURRENT_DIRECTORY, ...testedPaths(args)];
};

const runnersOf = (args: readonly string[], starts: readonly string[]): readonly Simple[] =>
  pipe(
    Arr.findFirstIndex(args, (arg) => FIND_RUNNERS.has(arg)),
    Option.match({
      onNone: (): readonly Simple[] => [],
      onSome: (at) => {
        const rest = Arr.drop(args, at + NEXT);
        const run = Arr.takeWhile(rest, (arg) => !FIND_ENDS.has(arg));
        const words = pipe(run, Arr.flatMap(replacedFound(starts)));
        return [
          { words, redirectTargets: [] },
          ...runnersOf(Arr.drop(rest, run.length + NEXT), starts),
        ];
      },
    }),
  );

export const foundCommands = (simple: Simple): readonly Simple[] =>
  pipe(
    programOf(simple.words),
    Option.filter((program) => program.name === FINDER),
    Option.match({
      onNone: (): readonly Simple[] => [],
      onSome: ({ args }) => {
        const starts = startsOf(args);
        return [...deletedBy(args, starts), ...runnersOf(args, starts)];
      },
    }),
  );
