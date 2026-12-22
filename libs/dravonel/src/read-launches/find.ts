import { Array as Arr, Option, String as Str, pipe } from "effect";

import { programOf } from "./launch.ts";
import type { Simple } from "./simple.ts";

/** @hime5 dravonel.find.finder */
const FINDER = "find";
/** @hime5 dravonel.find.find-delete */
const FIND_DELETE = "-delete";
/** @hime5 dravonel.find.find-runners */
const FIND_RUNNERS: ReadonlySet<string> = new Set(["-exec", "-execdir", "-ok", "-okdir"]);
/** @hime5 dravonel.find.find-path-tests */
const FIND_PATH_TESTS: ReadonlySet<string> = new Set(["-path", "-wholename", "-ipath"]);
/** @hime5 dravonel.find.find-ends */
const FIND_ENDS: ReadonlySet<string> = new Set([";", "+"]);
/** @hime5 dravonel.find.found */
const FOUND = "{}";
/** @hime5 dravonel.find.remover */
const REMOVER = "rm";
/** @hime5 dravonel.find.current-directory */
const CURRENT_DIRECTORY = ".";
/** @hime5 dravonel.find.next */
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
