import { Array as Arr, Option, pipe } from "effect";
import { parse } from "unbash";

import { foundCommands } from "./find.ts";
import { launchFrom, programOf } from "./launch.ts";
import { nestedScripts } from "./scripts.ts";
import type { Context, PipedSimple, Simple } from "./simple.ts";
import { simpleCommandsOf } from "./walk.ts";
import { writtenBy } from "./written.ts";

/** @hime5 dravonel.max-nesting */
const MAX_NESTING = 4;
/** @hime5 dravonel.most-repeats */
const MOST_REPEATS = 256;
/** @hime5 dravonel.next */
const NEXT = 1;
/** @hime5 dravonel.top-level */
const TOP_LEVEL = 0;

const fedWords = ({ input, ...simple }: PipedSimple): Simple => {
  if (Option.exists(launchFrom(simple.words), ({ fed }) => fed)) {
    return { ...simple, words: [...simple.words, ...input] };
  }
  return simple;
};

const commandsAt = (command: string, depth: number, context: Context): readonly Simple[] => {
  const own = pipe(simpleCommandsOf(parse(command), context), Arr.map(fedWords));
  const direct = [...own, ...pipe(own, Arr.flatMap(foundCommands))];
  if (depth >= MAX_NESTING) {
    return direct;
  }
  const nested = pipe(
    direct,
    Arr.flatMap((simple) =>
      pipe(
        nestedScripts(simple),
        Arr.flatMap(({ text, variables }) =>
          commandsAt(text, depth + NEXT, {
            variables,
            repeats: simple.repeats,
            stdin: Option.none(),
            input: [],
          }),
        ),
      ),
    ),
  );
  return [...direct, ...nested];
};

/** @hime5 dravonel.launch */
type Launch = Readonly<{
  program: string;
  args: readonly string[];
  words: readonly string[];
  redirects: readonly string[];
  written: readonly string[];
}>;

/** @hime5 dravonel.no-program */
const NO_PROGRAM = { name: "", args: [] };

const launchOf = (simple: Simple): Launch => {
  const { words, redirectTargets } = simple;
  const { name, args } = Option.getOrElse(programOf(words), () => NO_PROGRAM);
  return { program: name, args, words, redirects: redirectTargets, written: writtenBy(simple) };
};

/** @hime5 dravonel.at-start */
const AT_START: Context = {
  variables: new Map(),
  stdin: Option.none(),
  input: [],
  repeats: MOST_REPEATS,
};

export const launchesIn = (text: string): readonly Launch[] =>
  pipe(commandsAt(text, TOP_LEVEL, AT_START), Arr.map(launchOf));
