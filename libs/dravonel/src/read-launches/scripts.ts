import { Array as Arr, Option, String as Str, pipe } from "effect";

import { programOf } from "./launch.ts";
import type { Program, Simple } from "./simple.ts";

/** @hime5 dravonel.scripts.shells */
const SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash"]);
/** @hime5 dravonel.scripts.evaluator */
const EVALUATOR = "eval";
/** @hime5 dravonel.scripts.script-flag */
const SCRIPT_FLAG = "c";
/** @hime5 dravonel.scripts.long-option */
const LONG_OPTION = "--";
/** @hime5 dravonel.scripts.short-option */
const SHORT_OPTION = "-";
/** @hime5 dravonel.scripts.next */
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
