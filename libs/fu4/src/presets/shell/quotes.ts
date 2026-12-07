import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { basenameOf, commandNameOf, literalOf } from "./command-name.ts";
import { report } from "./finding.ts";
import type { State } from "./finding.ts";
import { ancestors, assignmentNameOf, keywordOf } from "./node.ts";

/**
 * Length of the quote character stripped from each end of a single-quoted string, also the offset
 * of the command after a find exec flag.
 * @hime5 fu4.shell-quotes.quote-length
 */
const QUOTE = 1;

/**
 * How many ancestors are searched for an assignment or test that excuses a single-quoted
 * expression.
 * @hime5 fu4.shell-quotes.path-depth
 */
const PATH_DEPTH = 2;

/**
 * Detects a parameter expansion, command substitution or backtick inside single quotes, where it
 * will not expand.
 * @hime5 fu4.shell-quotes.expression
 */
const EXPRESSION = /\$[{(0-9a-zA-Z_]|`[^`]+`/u;

/**
 * Detects sed idioms such as an end-of-line address or a dollar followed by a sed command letter,
 * where a dollar in single quotes is intended.
 * @hime5 fu4.shell-quotes.sed-contra
 */
const SED_CONTRA =
  /\$[acdgGilpPsxy](?:$|[^a-zA-Z])|\$\{[ \t\n\v\f\r]*(?:$|\/|[acdgGilpPsxy](?:$|[^a-zA-Z]))/u;

/**
 * Prompt variables that are normally assigned single-quoted text meant to expand later.
 * @hime5 fu4.shell-quotes.commonly-quoted
 */
const COMMONLY_QUOTED = new Set(["PS1", "PS2", "PS3", "PS4", "PROMPT_COMMAND"]);

/**
 * find options whose following word is the command it runs.
 * @hime5 fu4.shell-quotes.exec-flags
 */
const EXEC_FLAGS = new Set(["-exec", "-execdir", "-ok", "-okdir"]);

/**
 * Syntax node types that end the upward search for the command owning a single-quoted string.
 * @hime5 fu4.shell-quotes.statements
 */
const STATEMENTS = new Set([
  "variable_assignment",
  "test_command",
  "if_statement",
  "while_statement",
  "for_statement",
  "c_style_for_statement",
  "case_statement",
  "subshell",
  "compound_statement",
  "function_definition",
  "unset_command",
  "negated_command",
  "program",
]);

/**
 * Commands that commonly take single-quoted code for another interpreter, so literal dollars there
 * are intended.
 * @hime5 fu4.shell-quotes.ok-commands
 */
const OK_COMMANDS = new Set([
  "trap",
  "sh",
  "bash",
  "ksh",
  "zsh",
  "ssh",
  "eval",
  "xprop",
  "alias",
  "sudo",
  "doas",
  "run0",
  "docker",
  "podman",
  "oc",
  "dpkg-query",
  "jq",
  "yq",
  "rename",
  "rg",
  "unset",
  "git filter-branch",
  "mumps -run %XCMD",
  "mumps -run LOOP%XCMD",
]);

/**
 * Shell executables whose -c argument is a script, so single-quoted expressions passed to them are
 * intended.
 * @hime5 fu4.shell-quotes.shells
 */
const SHELLS = new Set([
  "sh",
  "bash",
  "dash",
  "ash",
  "ksh",
  "ksh88",
  "ksh93",
  "mksh",
  "oksh",
  "zsh",
]);

/**
 * Matches a short option cluster that includes the c flag of a shell.
 * @hime5 fu4.shell-quotes.dash-c
 */
const DASH_C = /^-[a-zA-Z]*c[a-zA-Z]*$/u;

/**
 * Shell options that consume the next word as their value.
 * @hime5 fu4.shell-quotes.valued-flags
 */
const VALUED_FLAGS = new Set(["-o", "+o", "-O", "+O"]);

/**
 * Number of words skipped past a command or a valued option.
 * @hime5 fu4.shell-quotes.value-step
 */
const VALUE = 1;

/** Literal text of the name and each argument of a command, when they are plain words. */
const literalTexts = (node: SyntaxNode): readonly Option.Option<string>[] =>
  pipe(
    [...Option.toArray(fieldOf("name")(node)), ...fieldsOf("argument")(node)],
    Arr.map(literalOf),
  );

/** Command a find invocation runs through an exec flag, or find itself. */
const findCommand = (node: SyntaxNode): string =>
  pipe(
    literalTexts(node),
    Arr.dropWhile((text) => !Option.exists(text, (found) => EXEC_FLAGS.has(found))),
    Arr.get(QUOTE),
    Option.flatten,
    Option.getOrElse(() => "find"),
  );

/** Tells whether a command's leading literal words equal the given words. */
const prefixed = (node: SyntaxNode, words: readonly string[]): boolean => {
  const texts = literalTexts(node);
  return pipe(
    words,
    Arr.every((word, index) =>
      pipe(
        Arr.get(texts, index),
        Option.flatten,
        Option.exists((text) => text === word),
      ),
    ),
  );
};

/** Distinguishes the mumps invocations that run code given as an argument. */
const mumpsCommand = (node: SyntaxNode): string => {
  if (prefixed(node, ["mumps", "-run", "%XCMD"])) {
    return "mumps -run %XCMD";
  }
  if (prefixed(node, ["mumps", "-run", "LOOP%XCMD"])) {
    return "mumps -run LOOP%XCMD";
  }
  return "mumps";
};

/**
 * Name a command is matched by for the exemption list, refined for find, git filter-branch and
 * mumps.
 */
const commandOf = (node: SyntaxNode): string => {
  const name = pipe(
    commandNameOf(node),
    Option.map(basenameOf),
    Option.getOrElse(() => ""),
  );
  switch (name) {
    case "find": {
      return findCommand(node);
    }
    case "git": {
      if (prefixed(node, ["git", "filter-branch"])) {
        return "git filter-branch";
      }
      return "git";
    }
    case "mumps": {
      return mumpsCommand(node);
    }
    default: {
      return name;
    }
  }
};

/** Finds the command or declaration that owns a node, stopping at enclosing statements. */
const closestNode = (node: SyntaxNode): Option.Option<SyntaxNode> => {
  for (const parent of ancestors(node)) {
    if (parent.type === "command" || parent.type === "declaration_command") {
      return Option.some(parent);
    }
    if (parent.type === "redirected_statement") {
      return pipe(
        fieldOf("body")(parent),
        Option.filter((body) => body.type === "command"),
      );
    }
    if (
      STATEMENTS.has(parent.type) &&
      !(
        parent.type === "variable_assignment" &&
        Option.exists(Option.fromNullishOr(parent.parent), (owner) => owner.type === "command")
      )
    ) {
      return Option.none();
    }
  }
  return Option.none();
};

/** Name used to judge an owning command, its keyword for a declaration. */
const nameOf = (command: SyntaxNode): string => {
  if (command.type === "declaration_command") {
    return keywordOf(command);
  }
  return commandOf(command);
};

/** Tells whether a list of shell options ends with the c flag, skipping valued options. */
const endsWithDashC = (options: readonly string[]): boolean => {
  const [flag = "", ...rest] = options;
  if (Arr.isReadonlyArrayEmpty(rest)) {
    return DASH_C.test(flag);
  }
  if (VALUED_FLAGS.has(flag)) {
    return endsWithDashC(Arr.drop(rest, VALUE));
  }
  if (Str.startsWith("-")(flag) || Str.startsWith("+")(flag)) {
    return endsWithDashC(rest);
  }
  return false;
};

/** Tells whether words start with a shell executable called with -c. */
const isShellInvocation = (words: readonly string[]): boolean =>
  Option.match(Arr.head(words), {
    onNone: () => false,
    onSome: (first) => SHELLS.has(basenameOf(first)) && endsWithDashC(Arr.drop(words, VALUE)),
  });

/** Tells whether a shell -c invocation starts anywhere in the words, such as after sudo or env. */
const anyTail = (words: readonly string[]): boolean =>
  Arr.isReadonlyArrayNonEmpty(words) &&
  (isShellInvocation(words) || anyTail(Arr.drop(words, VALUE)));

/** Tells whether a word spans a node. */
const contains =
  (node: SyntaxNode) =>
  (word: SyntaxNode): boolean =>
    word.start <= node.start && node.end <= word.end;

/** Tells whether a node is the script argument of a shell -c invocation inside a command. */
const isShellScriptArgument = (node: SyntaxNode, command: SyntaxNode): boolean => {
  if (command.type !== "command") {
    return false;
  }
  const words = [...Option.toArray(fieldOf("name")(command)), ...fieldsOf("argument")(command)];
  const before = pipe(
    words,
    Arr.takeWhile((word) => !contains(node)(word)),
    Arr.map((word) => Option.getOrElse(literalOf(word), () => "")),
  );
  return anyTail(before);
};

/** Excuses a single-quoted expression assigned to a prompt variable or tested with -v. */
const isOkAssignment = (node: SyntaxNode): boolean =>
  pipe(
    ancestors(node),
    Arr.take(PATH_DEPTH),
    Arr.some(
      (parent) =>
        Option.exists(assignmentNameOf(parent), (name) => COMMONLY_QUOTED.has(name)) ||
        (parent.type === "unary_expression" &&
          pipe(
            parent.children,
            Arr.some((child) => child.text === "-v"),
          )),
    ),
  );

/** Excuses a single-quoted expression passed to a command that runs it in another interpreter. */
const isProbablyOk = (
  node: SyntaxNode,
  found: Option.Option<SyntaxNode>,
  command: string,
): boolean =>
  isOkAssignment(node) ||
  OK_COMMANDS.has(command) ||
  Str.endsWith("awk")(command) ||
  Str.startsWith("perl")(command) ||
  Option.exists(found, (each) => isShellScriptArgument(node, each));

/** Reports an expression written inside single quotes where it will not expand, as SC2016 does. */
export const checkSingleQuoted =
  (state: State) =>
  (node: SyntaxNode): void => {
    const text = Str.slice(QUOTE, -QUOTE)(node.text);
    if (!EXPRESSION.test(text)) {
      return;
    }
    const found = closestNode(node);
    const command = Option.match(found, { onNone: () => "", onSome: nameOf });
    const quiet =
      (command === "sed" && SED_CONTRA.test(text)) ||
      (command !== "sed" && isProbablyOk(node, found, command));
    if (!quiet) {
      report({ state, code: "singleQuotedExpression" })(node);
    }
  };
