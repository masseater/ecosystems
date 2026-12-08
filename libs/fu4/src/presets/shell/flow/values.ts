import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import { STATUS, appendAll, valueOf } from "./scope.ts";
import type { Scope, Status } from "./scope.ts";

/**
 * Characters that make an unquoted value split into words or glob.
 * @hime5 fu4.values.spaceful
 */
const SPACEFUL = /[ \t\n*?[]/u;

/**
 * Backslash escape in an unquoted word, removed before judging the value.
 * @hime5 fu4.values.word-escape
 */
const WORD_ESCAPE = /\\(?<char>.)/gsu;

/**
 * Backslash escapes that double quoted strings honor, removed before judging the value.
 * @hime5 fu4.values.string-escape
 */
const STRING_ESCAPE = /\\(?<char>[$`"\\\n])/gu;

/**
 * Node types that name a shell variable.
 * @hime5 fu4.values.variable-name-types
 */
const NAMES = new Set(["variable_name", "special_variable_name"]);

/**
 * Length of the quote around a raw string.
 * @hime5 fu4.values.raw-quote-length
 */
const QUOTE = 1;

/** Rates literal text as empty, safe to leave unquoted, or unsafe because it splits or globs. */
export const literalStatus = (text: string): Status => {
  if (Str.isEmpty(text)) {
    return STATUS.empty;
  }
  if (SPACEFUL.test(text)) {
    return STATUS.dirty;
  }
  return STATUS.clean;
};

/** Variable name a child node refers to, including the array name of a subscript. */
const nameOfChild = (child: SyntaxNode): Option.Option<string> => {
  if (NAMES.has(child.type)) {
    return Option.some(child.text);
  }
  if (child.type === "subscript") {
    return pipe(
      fieldOf("name")(child),
      Option.map((name) => name.text),
    );
  }
  return Option.none();
};

/** Variable a parameter expansion reads. */
export const variableOf = (node: SyntaxNode): Option.Option<string> =>
  pipe(node.namedChildren, Arr.findFirst(nameOfChild));

/**
 * Tells whether an expansion reads a variable as it is, without operators that change its value.
 */
const isUnmodified = (node: SyntaxNode, name: string): boolean =>
  node.type === "simple_expansion" || node.text === `\${${name}}`;

/**
 * Rates an expansion by what is known of the variable it reads, treating a modified expansion as
 * unsafe.
 */
const variableStatus = (scope: Scope, node: SyntaxNode): Status =>
  pipe(
    variableOf(node),
    Option.filter((name) => isUnmodified(node, name)),
    Option.match({
      onNone: (): Status => STATUS.dirty,
      onSome: (name) => valueOf(name)(scope),
    }),
  );

/** Rates one kind of shell value node in the current variable scope. */
type Rate = (scope: Scope, node: SyntaxNode) => Status;

/** Rates an unquoted word by its text with escapes removed. */
const wordStatus: Rate = (_scope, node) =>
  literalStatus(Str.replaceAll(WORD_ESCAPE, "$<char>")(node.text));

/**
 * Raters for each kind of shell value node.
 * @hime5 fu4.values.raters
 */
const RATES: ReadonlyMap<string, Rate> = new Map<string, Rate>([
  ["word", wordStatus],
  ["number", wordStatus],
  ["raw_string", (_scope, node): Status => literalStatus(Str.slice(QUOTE, -QUOTE)(node.text))],
  [
    "string_content",
    (_scope, node): Status => literalStatus(Str.replaceAll(STRING_ESCAPE, "$<char>")(node.text)),
  ],
  ["simple_expansion", variableStatus],
  ["expansion", variableStatus],
  ["arithmetic_expansion", (): Status => STATUS.clean],
]);

/**
 * Node types whose rating combines their parts.
 * @hime5 fu4.values.compound-types
 */
const PARTS = new Set(["string", "concatenation"]);

/** Rates a node with the rater of its kind, treating unknown kinds as unsafe. */
const rated = (scope: Scope, node: SyntaxNode): Status =>
  pipe(
    Option.fromNullishOr(RATES.get(node.type)),
    Option.match({
      onNone: (): Status => STATUS.dirty,
      onSome: (rate) => rate(scope, node),
    }),
  );

/**
 * Rates a shell value, combining strings and concatenations from their parts, to tell whether it is
 * safe unquoted.
 */
export const valueStatus =
  (scope: Scope) =>
  (node: SyntaxNode): Status => {
    if (PARTS.has(node.type)) {
      const partStatus = valueStatus(scope);
      return appendAll(pipe(node.namedChildren, Arr.map(partStatus)));
    }
    return rated(scope, node);
  };

/** Tells whether an expansion reads a variable known to hold a value that is safe unquoted. */
export const isCleanRead =
  (scope: Scope) =>
  (node: SyntaxNode): boolean =>
    pipe(
      variableOf(node),
      Option.exists((name) => valueOf(name)(scope) === "clean"),
    );
