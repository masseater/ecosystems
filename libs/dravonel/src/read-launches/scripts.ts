import { Array as Arr, Option, String as Str, pipe } from "effect";

import { launchFrom, programOf } from "./launch.ts";
import { afterOptions, hasLetter, isOption, valued } from "./options.ts";
import type { Program, Simple } from "./simple.ts";

/** @hime5 dravonel.scripts.shells */
const SHELLS: ReadonlySet<string> = new Set(["sh", "bash", "zsh", "dash", "ksh", "ash"]);
/** @hime5 dravonel.scripts.script-takers */
const SCRIPT_TAKERS: ReadonlySet<string> = new Set(["su", "runuser", "script"]);
/** @hime5 dravonel.scripts.evaluator */
const EVALUATOR = "eval";
/** @hime5 dravonel.scripts.trapper */
const TRAPPER = "trap";
/** @hime5 dravonel.scripts.script-letter */
const SCRIPT_LETTER = "c";
/** @hime5 dravonel.scripts.stdin-letter */
const STDIN_LETTER = "s";
/** @hime5 dravonel.scripts.stdin-operand */
const STDIN_OPERAND = "-";
/** @hime5 dravonel.scripts.first */
const FIRST = 0;
/** @hime5 dravonel.scripts.next */
const NEXT = 1;
/** @hime5 dravonel.scripts.trap-words */
const TRAP_WORDS = 2;
/** @hime5 dravonel.scripts.shell-options */
const SHELL_OPTIONS = valued("oO", ["rcfile", "init-file"]);
/** @hime5 dravonel.scripts.no-values */
const NO_VALUES = valued();

const operandsOf = (args: readonly string[]): readonly string[] =>
  Arr.drop(args, afterOptions(args, FIRST, NO_VALUES));

const givenScript = (args: readonly string[]): Option.Option<string> =>
  pipe(
    Arr.findFirstIndex(args, hasLetter(SCRIPT_LETTER)),
    Option.flatMap((at) => Arr.get(args, afterOptions(args, at + NEXT, SHELL_OPTIONS))),
  );

const namesNoFile = (args: readonly string[]): boolean =>
  pipe(
    args,
    Arr.drop(afterOptions(args, FIRST, SHELL_OPTIONS)),
    Arr.every((arg) => arg === STDIN_OPERAND),
  );

const readScript = (args: readonly string[], stdin: Option.Option<string>): Option.Option<string> =>
  pipe(
    stdin,
    Option.filter(() => pipe(args, Arr.some(hasLetter(STDIN_LETTER))) || namesNoFile(args)),
  );

const trappedScript = (args: readonly string[]): Option.Option<string> =>
  pipe(
    Option.some(operandsOf(args)),
    Option.filter((operands) => operands.length >= TRAP_WORDS),
    Option.filter(
      () =>
        !pipe(
          Arr.head(args),
          Option.exists((arg) => isOption(arg) && arg !== "--"),
        ),
    ),
    Option.flatMap(Arr.head),
  );

const scriptOf = ({ name, args }: Program, stdin: Option.Option<string>): Option.Option<string> => {
  if (SHELLS.has(name)) {
    return pipe(
      givenScript(args),
      Option.orElse(() => readScript(args, stdin)),
    );
  }
  if (SCRIPT_TAKERS.has(name)) {
    return givenScript(args);
  }
  if (name === EVALUATOR) {
    return Option.some(Arr.join(operandsOf(args), " "));
  }
  if (name === TRAPPER) {
    return trappedScript(args);
  }
  return Option.none();
};

export const nestedScripts = ({ words, stdin }: Simple): readonly string[] =>
  pipe(
    programOf(words),
    Option.flatMap((program) => scriptOf(program, stdin)),
    Option.orElse(() =>
      pipe(
        launchFrom(words),
        Option.flatMap(({ script }) => script),
      ),
    ),
    Option.filter(Str.isNonEmpty),
    Option.toArray,
  );
