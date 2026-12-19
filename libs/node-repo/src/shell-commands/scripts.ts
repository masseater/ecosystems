import { Array as Arr, Option, String as Str, pipe } from "effect";

import { programOf } from "#/shell-commands/launch.ts";
import type { Program, Simple } from "#/shell-commands/types.ts";

/** @hime5 node-repo.shell-commands.scripts.shells */
const SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash"]);
/** @hime5 node-repo.shell-commands.scripts.evaluator */
const EVALUATOR = "eval";
/** @hime5 node-repo.shell-commands.scripts.script-flag */
const SCRIPT_FLAG = "c";
/** @hime5 node-repo.shell-commands.scripts.long-option */
const LONG_OPTION = "--";
/** @hime5 node-repo.shell-commands.scripts.short-option */
const SHORT_OPTION = "-";
/** @hime5 node-repo.shell-commands.scripts.next */
const NEXT = 1;

const isScriptFlag = (arg: string): boolean =>
  Str.startsWith(SHORT_OPTION)(arg) &&
  !Str.startsWith(LONG_OPTION)(arg) &&
  Str.includes(SCRIPT_FLAG)(arg);

const scriptOf = (program: Program): Option.Option<string> =>
  pipe(
    Arr.findFirstIndex(program.args, isScriptFlag),
    Option.flatMap((at) => Arr.get(program.args, at + NEXT)),
  );

export const nestedScripts = (simple: Simple): readonly string[] =>
  pipe(
    programOf(simple.words),
    Option.flatMap((program) => {
      if (SHELLS.has(program.name)) {
        return scriptOf(program);
      }
      if (program.name === EVALUATOR) {
        return Option.some(Arr.join(program.args, " "));
      }
      return Option.none();
    }),
    Option.toArray,
  );
