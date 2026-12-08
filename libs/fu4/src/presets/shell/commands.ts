import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { report } from "./finding.ts";
import type { State } from "./finding.ts";
import { firstNamed } from "./node.ts";

/**
 * Count of exactly one argument, also the shortest command name that may end with a dot.
 * @hime5 fu4.shell-commands.single
 */
const SINGLE = 1;

/**
 * Number of quote characters around a quoted substitution.
 * @hime5 fu4.shell-commands.quotes
 */
const QUOTES = 2;

/**
 * Commands that take a bare equals sign as a comparison operator, not as a misspaced assignment.
 * @hime5 fu4.shell-commands.comparisons
 */
const COMPARISONS = new Set(["test", "expr"]);

/** A simple command split into its node, name and arguments. */
interface Command {
  readonly node: SyntaxNode;
  readonly name: Option.Option<SyntaxNode>;
  readonly arguments: readonly SyntaxNode[];
}

/** Source text of a command's name. */
const nameText = (command: Command): string =>
  pipe(
    command.name,
    Option.map((name) => name.text),
    Option.getOrElse(() => ""),
  );

/** Argument of a command given exactly one. */
const onlyArgument = (command: Command): Option.Option<SyntaxNode> =>
  pipe(
    Arr.head(command.arguments),
    Option.filter(() => command.arguments.length === SINGLE),
  );

/** Reports a command name ending with a dot, as SC2288 does. */
const checkTrailingDot = (state: State, command: Command): void => {
  const name = nameText(command);
  const dotted = pipe(
    command.name,
    Option.filter((node) => Option.exists(firstNamed(node), (word) => word.type === "word")),
    Option.filter(() => name.length > SINGLE && Str.endsWith(".")(name)),
  );
  for (const node of Option.toArray(dotted)) {
    report({ state, code: "trailingDot" })(node);
  }
};

/** Reports an assignment written with spaces around the equals sign, as SC2283 does. */
const checkSpacedAssignment = (state: State, command: Command): void => {
  const first = pipe(
    Arr.head(command.arguments),
    Option.filter((node) => node.text === "=" && node.type === "word"),
    Option.filter(() => Option.isSome(command.name) && !COMPARISONS.has(nameText(command))),
  );
  for (const node of Option.toArray(first)) {
    report({ state, code: "spacedAssignment" })(node);
  }
};

/** Tells whether a string holds only a command substitution. */
const isQuotedSubstitution = (node: SyntaxNode): boolean =>
  node.type === "string" &&
  node.namedChildren.length === SINGLE &&
  Option.exists(
    firstNamed(node),
    (child) =>
      child.type === "command_substitution" && node.text.length === child.text.length + QUOTES,
  );

/** Reports echo of a lone command substitution, as SC2005 does. */
const checkUselessEcho = (state: State, command: Command): void => {
  const only = pipe(
    onlyArgument(command),
    Option.filter(() => nameText(command) === "echo"),
    Option.filter((node) => node.type === "command_substitution" || isQuotedSubstitution(node)),
  );
  for (const node of Option.toArray(only)) {
    report({ state, code: "uselessEcho" })(node);
  }
};

/** Runs every per-command check on a simple command. */
export const checkCommand =
  (state: State) =>
  (node: SyntaxNode): void => {
    const command: Command = {
      node,
      name: fieldOf("name")(node),
      arguments: fieldsOf("argument")(node),
    };
    checkTrailingDot(state, command);
    checkSpacedAssignment(state, command);
    checkUselessEcho(state, command);
  };
