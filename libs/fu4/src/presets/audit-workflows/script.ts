import { Array as Arr, Option, String as Str, pipe } from "effect";

import { SCRIPT_LANGUAGE } from "#/config/index.ts";
import type { ScriptLanguage, Source, SyntaxNode } from "#/config/index.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { descendants, fieldOf, fieldsOf, isType, ofType } from "#/presets/syntax/index.ts";

import { extractAllFenced } from "./expressions.ts";
import { normalizeShell } from "./shell.ts";

/**
 * Parses the text of a run script in a given shell language into a syntax tree, supplied by the
 * host so the audit needs no parser of its own.
 */
export type ScriptParser = (language: ScriptLanguage, text: string) => Source;

/**
 * Shell families a step's run script can be written in, after shell names such as sh or powershell
 * are folded together.
 */
export type Dialect = "bash" | "pwsh" | "cmd";

/**
 * Shell families whose run scripts can be parsed into commands; cmd is left out because no parser
 * reads it.
 */
export type ScriptDialect = Exclude<Dialect, "cmd">;

/**
 * A command invocation found in a run script, with its program, arguments, offset and original text
 * for findings.
 */
export interface Command {
  readonly name: string;
  readonly args: readonly string[];
  readonly start: number;
  readonly text: string;
}

/**
 * Recovers the source text a syntax node covers, so commands are reported as written rather than as
 * masked.
 */
export type Original = (node: SyntaxNode) => string;

/**
 * Maps every shell name a step may declare to the family whose syntax its script follows.
 * @hime5 fu4.script.dialects
 */
const DIALECTS: ReadonlyMap<string, Dialect> = new Map([
  ["bash", "bash"],
  ["sh", "bash"],
  ["zsh", "bash"],
  ["cmd", "cmd"],
  ["pwsh", "pwsh"],
  ["powershell", "pwsh"],
]);

/**
 * Parser language to use for each parsable shell family.
 * @hime5 fu4.script.languages
 */
const LANGUAGES = { bash: SCRIPT_LANGUAGE.bash, pwsh: SCRIPT_LANGUAGE.powershell } as const;

/**
 * PowerShell syntax node types that count as arguments of a command.
 * @hime5 fu4.script.pwsh-args
 */
const PWSH_ARGS = ["command_argument", "command_parameter"] as const;

/**
 * PowerShell syntax node types that can follow a command name, used to skip commands that have
 * nothing after them.
 * @hime5 fu4.script.pwsh-elements
 */
const PWSH_ELEMENTS = [
  ...PWSH_ARGS,
  "redirection",
  "comment",
  "line_continuation",
  "verbatim_arguments",
] as const;

/**
 * Shell a step runs its script with, falling back to bash as GitHub Actions does when none is set.
 */
export const shellOf = (step: StepView): string =>
  Option.match(step.shell(), { onNone: () => "bash", onSome: ([shell]) => shell });

/** Finds the shell family of a step's script, or nothing for a shell the audit does not know. */
export const dialectOf = (step: StepView): Option.Option<Dialect> =>
  pipe(shellOf(step), normalizeShell, (shell) => Option.fromNullishOr(DIALECTS.get(shell)));

/** Finds the shell family of a step's script only when it can be parsed, dropping cmd. */
export const scriptDialectOf = (step: StepView): Option.Option<ScriptDialect> =>
  Option.filter(dialectOf(step), (dialect): dialect is ScriptDialect => dialect !== "cmd");

/** Parses a script in a shell family into its root syntax node, if the parser produced one. */
export const treeOf =
  (parse: ScriptParser) =>
  (dialect: ScriptDialect, text: string): Option.Option<SyntaxNode> =>
    Option.fromNullishOr(parse(LANGUAGES[dialect], text).syntax);

/**
 * Character that overwrites expression fences in a script so the shell parser sees plain words of
 * the same length.
 * @hime5 fu4.script.mask
 */
const MASK = "x";

/**
 * Offset of the beginning of the script, where the unmasked prefix starts.
 * @hime5 fu4.script.start
 */
const START = 0;

/**
 * Replaces every GitHub expression fence in a script with filler of equal length, keeping offsets
 * while hiding syntax the shell parser cannot read.
 */
const masked = (text: string): string =>
  Arr.reduce(
    extractAllFenced(text),
    text,
    (current, { start, end }) =>
      `${Str.slice(START, start)(current)}${Str.repeat(end - start)(MASK)}${Str.slice(end)(current)}`,
  );

/** Builds a reader of the unmasked script text behind a syntax node. */
export const originalOf =
  (text: string): Original =>
  (node) =>
    Str.slice(node.start, node.end)(text);

/**
 * Parses a script after masking its expressions, so offsets in the tree still match the original
 * text.
 */
export const maskedTreeOf =
  (parse: ScriptParser) =>
  (dialect: ScriptDialect, text: string): Option.Option<SyntaxNode> =>
    treeOf(parse)(dialect, masked(text));

/** Reads a bash command node into a command with arguments, skipping commands run without any. */
const bashCommand =
  (original: Original) =>
  (node: SyntaxNode): Option.Option<Command> => {
    const args = pipe(
      fieldsOf("argument")(node),
      Arr.filter((child) => child.named),
    );
    if (!Arr.isReadonlyArrayNonEmpty(args)) {
      return Option.none();
    }
    return Option.map(fieldOf("name")(node), (name) => ({
      name: original(name),
      args: pipe(args, Arr.map(original)),
      start: node.start,
      text: original(node),
    }));
  };

/**
 * Finds the node naming the program of a PowerShell command, including one invoked through the call
 * operator.
 */
const pwshName = (name: SyntaxNode): Option.Option<SyntaxNode> => {
  if (name.type === "invocation_operator_command") {
    return ofType("command_argument")(fieldOf("command")(name));
  }
  return Option.liftPredicate(name, isType("command_name"));
};

/**
 * Reads a PowerShell command node into a command with arguments, skipping commands with nothing
 * after the name.
 */
const pwshCommand =
  (original: Original) =>
  (node: SyntaxNode): Option.Option<Command> => {
    const elements = pipe(
      node.children,
      Arr.filter((child) => child.field !== "name" && isType(...PWSH_ELEMENTS)(child)),
    );
    if (!Arr.isReadonlyArrayNonEmpty(elements)) {
      return Option.none();
    }
    return pipe(
      fieldOf("name")(node),
      Option.flatMap(pwshName),
      Option.map((name) => ({
        name: original(name),
        args: pipe(elements, Arr.filter(isType(...PWSH_ARGS)), Arr.map(original)),
        start: node.start,
        text: original(node),
      })),
    );
  };

/**
 * Command reader to use for each parsable shell family.
 * @hime5 fu4.script.command-readers
 */
const COMMANDS = { bash: bashCommand, pwsh: pwshCommand } as const;

/** Collects every command with arguments under a script's syntax tree. */
const commandsOf =
  (dialect: ScriptDialect, run: string) =>
  (root: SyntaxNode): readonly Command[] =>
    pipe(
      descendants(root),
      Arr.filter(isType("command")),
      Arr.flatMap((node) => Option.toArray(COMMANDS[dialect](originalOf(run))(node))),
    );

/**
 * Finds the commands in a step's script that a rule cares about, as the shared entry point for
 * rules that inspect run scripts.
 */
export const matchingCommands =
  (matches: (command: Command) => boolean) =>
  (parse: ScriptParser) =>
  (dialect: ScriptDialect, run: string): readonly Command[] =>
    pipe(
      Option.toArray(maskedTreeOf(parse)(dialect, run)),
      Arr.flatMap(commandsOf(dialect, run)),
      Arr.filter(matches),
    );
