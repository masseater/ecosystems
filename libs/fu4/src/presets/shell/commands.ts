import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { report } from "./finding.ts";
import type { State } from "./finding.ts";
import { firstNamed } from "./node.ts";

/** @hime5 fu4.shell-commands.single Count of exactly one argument, also the shortest command name that may end with a dot. */
const SINGLE = 1;

/** @hime5 fu4.shell-commands.quotes Number of quote characters around a quoted substitution. */
const QUOTES = 2;

/** @hime5 fu4.shell-commands.comparisons Commands that take a bare equals sign as a comparison operator, not as a misspaced assignment. */
const COMPARISONS = new Set(["test", "expr"]);

interface Command {
  readonly node: SyntaxNode;
  readonly name: Option.Option<SyntaxNode>;
  readonly arguments: readonly SyntaxNode[];
}

const nameText = (command: Command): string =>
  pipe(
    command.name,
    Option.map((name) => name.text),
    Option.getOrElse(() => ""),
  );

const onlyArgument = (command: Command): Option.Option<SyntaxNode> =>
  pipe(
    Arr.head(command.arguments),
    Option.filter(() => command.arguments.length === SINGLE),
  );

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

const isQuotedSubstitution = (node: SyntaxNode): boolean =>
  node.type === "string" &&
  node.namedChildren.length === SINGLE &&
  Option.exists(
    firstNamed(node),
    (child) =>
      child.type === "command_substitution" && node.text.length === child.text.length + QUOTES,
  );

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
