import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";

import type { CodeName } from "./codes.ts";
import { commandNameOf, effectiveWordOf } from "./command-name.ts";
import { contextOf } from "./context.ts";
import { report } from "./finding.ts";
import type { State } from "./finding.ts";
import { ancestors, parentOf, sameNode } from "./node.ts";

/**
 * Special parameters that always hold numbers or flags, so word splitting cannot hurt them
 * unquoted.
 * @hime5 fu4.shell-words.numeric-parameters
 */
const NUMERIC = new Set(["$#", "$?", "$$", "$!", "$-"]);

/** Tells whether an expansion always yields a number, such as a special parameter or a length. */
const isNumeric = (expansion: string): boolean =>
  NUMERIC.has(expansion) || Str.startsWith("${#")(expansion);

/** Tells whether an expansion yields every element of an array. */
const isArray = (expansion: string): boolean =>
  expansion === "$@" || Str.endsWith("[@]}")(expansion);

/**
 * Matches an alternate-value expansion, which is commonly left unquoted on purpose to drop an empty
 * argument.
 * @hime5 fu4.shell-words.quoted-alternative
 */
const QUOTED_ALTERNATIVE = /^\$\{[^:+]*(?:\[[^\]]*\])?:?\+/u;

/**
 * Matches a word that looks like an assignment to an expanded name.
 * @hime5 fu4.shell-words.assignment-like
 */
const ASSIGNMENT_LIKE = /^\$\{?\w+\}?=/u;

/**
 * Backslash-escaped double quote that surrounds an expansion inside quoted backticks.
 * @hime5 fu4.shell-words.escaped-quote
 */
const ESCAPED_QUOTE = String.raw`\"`;

/**
 * Commands whose substituted output is meant to be split into words.
 * @hime5 fu4.shell-words.split-commands
 */
const SPLIT_COMMANDS = new Set(["seq", "pgrep"]);

/**
 * Count of a single named child and the step to an adjacent sibling.
 * @hime5 fu4.shell-words.one
 */
const ONE = 1;

/** Widens an expansion to the double-quoted string it fills alone. */
const wordOf = (node: SyntaxNode): SyntaxNode =>
  pipe(
    parentOf(node),
    Option.filter((parent) => parent.type === "string" && parent.namedChildren.length === ONE),
    Option.getOrElse(() => node),
  );

/** Tells whether an expansion is the word a command runs. */
const usedAsCommandName = (node: SyntaxNode): boolean => {
  const word = wordOf(node);
  const command = pipe(
    parentOf(word),
    Option.flatMap((parent) => {
      if (parent.type === "command_name") {
        return parentOf(parent);
      }
      return Option.some(parent);
    }),
    Option.filter((parent) => parent.type === "command"),
  );
  return pipe(
    command,
    Option.flatMap(effectiveWordOf),
    Option.exists((effective) => effective.id === word.id || effective.id === node.id),
  );
};

/** Tells whether an expansion starts a command name that looks like an assignment. */
const isAssignmentLike = (node: SyntaxNode): boolean =>
  pipe(
    parentOf(node),
    Option.filter(
      (parent) =>
        parent.type === "concatenation" &&
        Option.exists(Arr.head(parent.namedChildren), sameNode(node)) &&
        ASSIGNMENT_LIKE.test(parent.text),
    ),
    Option.flatMap(parentOf),
    Option.exists((parent) => parent.type === "command_name"),
  );

/** Tells whether a node sits in a backtick substitution inside double quotes. */
const isInQuotedBackticks = (node: SyntaxNode): boolean =>
  pipe(
    ancestors(node),
    Arr.some(
      (parent) =>
        parent.type === "command_substitution" &&
        Str.startsWith("`")(parent.text) &&
        Option.exists(parentOf(parent), (outer) => outer.type === "string"),
    ),
  );

/**
 * Tells whether an expansion is surrounded by escaped quotes inside quoted backticks, which quotes
 * it.
 */
const isEscapedQuoted = (node: SyntaxNode): boolean =>
  pipe(
    parentOf(node),
    Option.filter((parent) => parent.type === "concatenation"),
    Option.exists((parent) => {
      const siblings = parent.namedChildren;
      const index = Arr.findFirstIndex(siblings, sameNode(node));
      return Option.exists(index, (found) => {
        const before = Arr.get(siblings, found - ONE);
        const after = Arr.get(siblings, found + ONE);
        return (
          Option.exists(before, (sibling) => Str.endsWith(ESCAPED_QUOTE)(sibling.text)) &&
          Option.exists(after, (sibling) => Str.startsWith(ESCAPED_QUOTE)(sibling.text))
        );
      });
    }),
  ) && isInQuotedBackticks(node);

/** Tells whether an expansion is in a command position where quoting is not expected. */
const isCommandName = (node: SyntaxNode): boolean =>
  usedAsCommandName(node) || isAssignmentLike(node) || isEscapedQuoted(node);

/** Tells whether a substitution runs a command whose output is meant to be split. */
const shouldBeSplit = (node: SyntaxNode): boolean =>
  node.namedChildren.length === ONE &&
  pipe(
    Arr.head(node.namedChildren),
    Option.filter((child) => child.type === "command"),
    Option.flatMap(commandNameOf),
    Option.exists((name) => SPLIT_COMMANDS.has(name)),
  );

/** Tells whether an unquoted expansion is known safe and so goes unreported. */
const isQuiet = (state: State, node: SyntaxNode): boolean =>
  state.cleanReads.has(node.id) || isCommandName(node) || QUOTED_ALTERNATIVE.test(node.text);

/** Diagnostic for an unquoted expansion in a plain word. */
const wordCode = (
  state: State,
  node: SyntaxNode,
): Option.Option<Extract<ExpansionCode, "unquotedArray" | "unquotedExpansion">> => {
  if (isArray(node.text)) {
    return Option.some("unquotedArray");
  }
  return pipe(
    Option.some("unquotedExpansion" as const),
    Option.filter(() => !isNumeric(node.text) && !isQuiet(state, node)),
  );
};

/** Diagnostics an expansion can raise, by the context it appears in. */
type ExpansionCode = Extract<
  CodeName,
  "arithmeticDollar" | "unquotedArray" | "unquotedArrayElement" | "unquotedExpansion"
>;

/** Diagnostic an expansion raises in its context, if any. */
const expansionCode = (state: State, node: SyntaxNode): Option.Option<ExpansionCode> => {
  const context = contextOf(node);
  if (context === "word") {
    return wordCode(state, node);
  }
  if (context === "array") {
    return Option.some("unquotedArrayElement" as const);
  }
  const arithmetic =
    context === "arithmetic" && node.type === "simple_expansion" && !isNumeric(node.text);
  return pipe(
    Option.some("arithmeticDollar" as const),
    Option.filter(() => arithmetic),
  );
};

/**
 * Reports an expansion that is unquoted where splitting matters or needlessly prefixed in
 * arithmetic.
 */
export const checkExpansion =
  (state: State) =>
  (node: SyntaxNode): void => {
    for (const code of Option.toArray(expansionCode(state, node))) {
      report({ state, code })(node);
    }
  };

/** Reports an unquoted command substitution and legacy backticks. */
export const checkSubstitution =
  (state: State) =>
  (node: SyntaxNode): void => {
    if (contextOf(node) === "word" && !usedAsCommandName(node) && !shouldBeSplit(node)) {
      report({ state, code: "unquotedSubstitution" })(node);
    }
    if (Str.startsWith("`")(node.text)) {
      report({ state, code: "backticks" })(node);
    }
  };
