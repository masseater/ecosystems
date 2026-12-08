import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { basenameOf, commandNameOf, literalOf } from "./command-name.ts";
import { report } from "./finding.ts";
import type { State } from "./finding.ts";
import { ancestors, assignmentNameOf, keywordOf } from "./node.ts";

/** @hime5 fu4.shell-quotes.quote-length Length of the quote character stripped from each end of a single-quoted string, also the offset of the command after a find exec flag. */
const QUOTE = 1;

/** @hime5 fu4.shell-quotes.path-depth How many ancestors are searched for an assignment or test that excuses a single-quoted expression. */
const PATH_DEPTH = 2;

/** @hime5 fu4.shell-quotes.expression Detects a parameter expansion, command substitution or backtick inside single quotes, where it will not expand. */
const EXPRESSION = /\$[{(0-9a-zA-Z_]|`[^`]+`/u;

/** @hime5 fu4.shell-quotes.sed-contra Detects sed idioms such as an end-of-line address or a dollar followed by a sed command letter, where a dollar in single quotes is intended. */
const SED_CONTRA =
  /\$[acdgGilpPsxy](?:$|[^a-zA-Z])|\$\{[ \t\n\v\f\r]*(?:$|\/|[acdgGilpPsxy](?:$|[^a-zA-Z]))/u;

/** @hime5 fu4.shell-quotes.commonly-quoted Prompt variables that are normally assigned single-quoted text meant to expand later. */
const COMMONLY_QUOTED = new Set(["PS1", "PS2", "PS3", "PS4", "PROMPT_COMMAND"]);

/** @hime5 fu4.shell-quotes.exec-flags find options whose following word is the command it runs. */
const EXEC_FLAGS = new Set(["-exec", "-execdir", "-ok", "-okdir"]);

/** @hime5 fu4.shell-quotes.statements Syntax node types that end the upward search for the command owning a single-quoted string. */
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

/** @hime5 fu4.shell-quotes.ok-commands Commands that commonly take single-quoted code for another interpreter, so literal dollars there are intended. */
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

/** @hime5 fu4.shell-quotes.shells Shell executables whose -c argument is a script, so single-quoted expressions passed to them are intended. */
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

/** @hime5 fu4.shell-quotes.dash-c Matches a short option cluster that includes the c flag of a shell. */
const DASH_C = /^-[a-zA-Z]*c[a-zA-Z]*$/u;

/** @hime5 fu4.shell-quotes.valued-flags Shell options that consume the next word as their value. */
const VALUED_FLAGS = new Set(["-o", "+o", "-O", "+O"]);

/** @hime5 fu4.shell-quotes.value-step Number of words skipped past a command or a valued option. */
const VALUE = 1;

const literalTexts = (node: SyntaxNode): readonly Option.Option<string>[] =>
  pipe(
    [...Option.toArray(fieldOf("name")(node)), ...fieldsOf("argument")(node)],
    Arr.map(literalOf),
  );

const findCommand = (node: SyntaxNode): string =>
  pipe(
    literalTexts(node),
    Arr.dropWhile((text) => !Option.exists(text, (found) => EXEC_FLAGS.has(found))),
    Arr.get(QUOTE),
    Option.flatten,
    Option.getOrElse(() => "find"),
  );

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

const mumpsCommand = (node: SyntaxNode): string => {
  if (prefixed(node, ["mumps", "-run", "%XCMD"])) {
    return "mumps -run %XCMD";
  }
  if (prefixed(node, ["mumps", "-run", "LOOP%XCMD"])) {
    return "mumps -run LOOP%XCMD";
  }
  return "mumps";
};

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

const nameOf = (command: SyntaxNode): string => {
  if (command.type === "declaration_command") {
    return keywordOf(command);
  }
  return commandOf(command);
};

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

const isShellInvocation = (words: readonly string[]): boolean =>
  Option.match(Arr.head(words), {
    onNone: () => false,
    onSome: (first) => SHELLS.has(basenameOf(first)) && endsWithDashC(Arr.drop(words, VALUE)),
  });

const anyTail = (words: readonly string[]): boolean =>
  Arr.isReadonlyArrayNonEmpty(words) &&
  (isShellInvocation(words) || anyTail(Arr.drop(words, VALUE)));

const contains =
  (node: SyntaxNode) =>
  (word: SyntaxNode): boolean =>
    word.start <= node.start && node.end <= word.end;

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
