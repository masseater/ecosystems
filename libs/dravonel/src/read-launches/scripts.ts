import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Variables } from "./expansion.ts";
import { outputOfFile } from "./expansion.ts";
import { launchFrom, programOf, quoted } from "./launch.ts";
import { afterOptions, hasLetter, isOption, optionValue, valued } from "./options.ts";
import type { Nested, Program, Simple } from "./simple.ts";
import { withParameters } from "./variables.ts";

/** @hime5 dravonel.scripts.shells */
const SHELLS = ["sh", "bash", "zsh", "dash", "ksh", "ash"];
/** @hime5 dravonel.scripts.script-takers */
const SCRIPT_TAKERS = ["su", "script"];
/** @hime5 dravonel.scripts.user-switcher */
const USER_SWITCHER = "runuser";
/** @hime5 dravonel.scripts.file-takers */
const FILE_TAKERS = ["source", "."];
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
/** @hime5 dravonel.scripts.stdin-files */
const STDIN_FILES: ReadonlySet<string> = new Set(["/dev/stdin", "/dev/fd/0", "/proc/self/fd/0"]);
/** @hime5 dravonel.scripts.given-command */
const GIVEN_COMMAND = { letter: SCRIPT_LETTER, name: "command" };
/** @hime5 dravonel.scripts.given-user */
const GIVEN_USER = { letter: "u", name: "user" };
/** @hime5 dravonel.scripts.first */
const FIRST = 0;
/** @hime5 dravonel.scripts.next */
const NEXT = 1;
/** @hime5 dravonel.scripts.trap-words */
const TRAP_WORDS = 2;
/** @hime5 dravonel.scripts.shell-options */
const SHELL_OPTIONS = valued("oO", ["rcfile", "init-file"]);
/** @hime5 dravonel.scripts.user-switcher-options */
const USER_SWITCHER_OPTIONS = valued("Ggu", ["group", "supp-group", "user"]);
/** @hime5 dravonel.scripts.no-values */
const NO_VALUES = valued();

const operandsOf = (args: readonly string[]): readonly string[] =>
  Arr.drop(args, afterOptions(args, FIRST, NO_VALUES));

/** @hime5 dravonel.scripts.script */
type Script = Readonly<{ text: string; parameters: Option.Option<readonly string[]> }>;

const inPlace = (text: string): Script => ({ text, parameters: Option.none() });

const givenScript = (args: readonly string[]): Option.Option<Script> =>
  pipe(
    Arr.findFirstIndex(args, hasLetter(SCRIPT_LETTER)),
    Option.map((at) => Arr.drop(args, afterOptions(args, at + NEXT, SHELL_OPTIONS))),
    Option.flatMap(
      Arr.matchLeft({
        onEmpty: () => Option.none(),
        onNonEmpty: (text, parameters) =>
          Option.some({ text, parameters: Option.some(parameters) }),
      }),
    ),
  );

const shellOperands = (args: readonly string[]): readonly string[] =>
  Arr.drop(args, afterOptions(args, FIRST, SHELL_OPTIONS));

const namesStdin = (operands: readonly string[]): boolean =>
  pipe(
    Arr.head(operands),
    Option.exists((file) => STDIN_FILES.has(file)),
  );

const readsStdin = (args: readonly string[]): boolean => {
  const operands = pipe(
    shellOperands(args),
    Arr.dropWhile((arg) => arg === STDIN_OPERAND),
  );
  return Arr.isReadonlyArrayEmpty(operands) || namesStdin(operands);
};

const readScript =
  (name: string, stdin: Option.Option<string>) =>
  (args: readonly string[]): Option.Option<Script> =>
    pipe(
      stdin,
      Option.filter(() => pipe(args, Arr.some(hasLetter(STDIN_LETTER))) || readsStdin(args)),
      Option.map((text) => ({ text, parameters: Option.some([name, ...shellOperands(args)]) })),
    );

const namedScript =
  (variables: Variables) =>
  (operands: readonly string[]): Option.Option<Script> =>
    pipe(
      Arr.head(operands),
      Option.flatMap((file) => outputOfFile(variables, file)),
      Option.map((text) => ({ text, parameters: Option.some(operands) })),
    );

const trappedScript = (args: readonly string[]): Option.Option<Script> =>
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
    Option.map(inPlace),
  );

const shellScript = (
  { name, args }: Program,
  { stdin, variables }: Pick<Simple, "stdin" | "variables">,
): Option.Option<Script> => {
  const operands = shellOperands(args);
  return pipe(
    givenScript(args),
    Option.orElse(() => namedScript(variables)(operands)),
    Option.orElse(() => readScript(name, stdin)(args)),
  );
};

/** @hime5 dravonel.scripts.reader */
type Reader = (program: Program, simple: Simple) => Option.Option<Script>;

const evaluated: Reader = ({ args }) => pipe(operandsOf(args), Arr.join(" "), inPlace, Option.some);

const sourced: Reader = ({ args }, { variables, stdin }) => {
  const operands = operandsOf(args);
  return pipe(
    namedScript(variables)(operands),
    Option.orElse(() =>
      pipe(
        stdin,
        Option.filter(() => namesStdin(operands)),
        Option.map((text) => ({ text, parameters: Option.some(operands) })),
      ),
    ),
  );
};

const taken: Reader = ({ args }) =>
  pipe(
    givenScript(args),
    Option.orElse(() =>
      pipe(
        optionValue(args, { from: FIRST, until: args.length }, GIVEN_COMMAND),
        Option.map(({ value }) => inPlace(value)),
      ),
    ),
  );

const runAsUser: Reader = (program, simple) => {
  const { args } = program;
  const after = afterOptions(args, FIRST, USER_SWITCHER_OPTIONS);
  return pipe(
    optionValue(args, { from: FIRST, until: after }, GIVEN_USER),
    Option.map(() => pipe(Arr.drop(args, after), Arr.map(quoted), Arr.join(" "), inPlace)),
    Option.orElse(() => taken(program, simple)),
  );
};

/** @hime5 dravonel.scripts.readers */
const READERS: ReadonlyMap<string, Reader> = new Map([
  ...pipe(
    SHELLS,
    Arr.map((name) => [name, shellScript] as const),
  ),
  ...pipe(
    SCRIPT_TAKERS,
    Arr.map((name) => [name, taken] as const),
  ),
  ...pipe(
    FILE_TAKERS,
    Arr.map((name) => [name, sourced] as const),
  ),
  [USER_SWITCHER, runAsUser],
  [EVALUATOR, evaluated],
  [TRAPPER, ({ args }: Program): Option.Option<Script> => trappedScript(args)],
]);

const scriptOf: Reader = (program, simple) =>
  pipe(
    Option.fromNullishOr(READERS.get(program.name)),
    Option.flatMap((read) => read(program, simple)),
  );

export const nestedScripts = (simple: Simple): readonly Nested[] =>
  pipe(
    programOf(simple.words),
    Option.flatMap((program) => scriptOf(program, simple)),
    Option.orElse(() =>
      pipe(
        launchFrom(simple.words),
        Option.flatMap(({ script }) => script),
        Option.map(inPlace),
      ),
    ),
    Option.filter(({ text }) => Str.isNonEmpty(text)),
    Option.map(({ text, parameters }) => ({
      text,
      variables: Option.match(parameters, {
        onNone: () => simple.variables,
        onSome: (words) => withParameters(simple.variables, words),
      }),
    })),
    Option.toArray,
  );
