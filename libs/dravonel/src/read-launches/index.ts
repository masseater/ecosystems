import { Array as Arr, Option, pipe } from "effect";
import { parse } from "unbash";

import { foundCommands } from "./find.ts";
import { launchFrom, programOf } from "./launch.ts";
import { nestedScripts } from "./scripts.ts";
import type { PipedSimple, Simple } from "./simple.ts";
import { simpleCommandsOf, variablesOf } from "./walk.ts";
import type { Variables } from "./words.ts";

/** @hime5 dravonel.max-nesting */
const MAX_NESTING = 4;
/** @hime5 dravonel.next */
const NEXT = 1;
/** @hime5 dravonel.top-level */
const TOP_LEVEL = 0;

const fedWords = ({ words, redirectTargets, input }: PipedSimple): Simple => {
  if (Option.exists(launchFrom(words, TOP_LEVEL, false), ({ fed }) => fed)) {
    return { words: [...words, ...input], redirectTargets };
  }
  return { words, redirectTargets };
};

const commandsAt = (command: string, depth: number, inherited: Variables): readonly Simple[] => {
  const script = parse(command);
  const variables = variablesOf(script, inherited);
  const own = pipe(simpleCommandsOf(script, variables), Arr.map(fedWords));
  const direct = [...own, ...pipe(own, Arr.flatMap(foundCommands))];
  if (depth >= MAX_NESTING) {
    return direct;
  }
  const nested = pipe(
    direct,
    Arr.flatMap(nestedScripts),
    Arr.flatMap((nestedScript) => commandsAt(nestedScript, depth + NEXT, variables)),
  );
  return [...direct, ...nested];
};

/** @hime5 dravonel.launch */
type Launch = Readonly<{
  program: string;
  args: readonly string[];
  words: readonly string[];
  redirects: readonly string[];
}>;

/** @hime5 dravonel.no-program */
const NO_PROGRAM = { name: "", args: [] };

const launchOf = ({ words, redirectTargets }: Simple): Launch => {
  const { name, args } = Option.getOrElse(programOf(words), () => NO_PROGRAM);
  return { program: name, args, words, redirects: redirectTargets };
};

export const launchesIn = (text: string): readonly Launch[] =>
  pipe(commandsAt(text, TOP_LEVEL, new Map()), Arr.map(launchOf));
