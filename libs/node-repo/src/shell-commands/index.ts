import { Array as Arr, Option, pipe } from "effect";
import { parse } from "unbash";

import { foundCommands } from "#/shell-commands/find.ts";
import { launchFrom } from "#/shell-commands/launch.ts";
import { nestedScripts } from "#/shell-commands/scripts.ts";
import type { PipedSimple, Simple } from "#/shell-commands/types.ts";
import { simpleCommandsOf, variablesOf } from "#/shell-commands/walk.ts";
import type { Variables } from "#/shell-commands/words.ts";

export { programOf } from "#/shell-commands/launch.ts";
export type { Program, Simple } from "#/shell-commands/types.ts";

/** @hime5 node-repo.shell-commands.max-nesting */
const MAX_NESTING = 4;
/** @hime5 node-repo.shell-commands.next */
const NEXT = 1;
/** @hime5 node-repo.shell-commands.top-level */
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

export const allSimpleCommands = (command: string): readonly Simple[] =>
  commandsAt(command, TOP_LEVEL, new Map());
