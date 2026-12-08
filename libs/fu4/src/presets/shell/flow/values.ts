import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

import { STATUS, appendAll, valueOf } from "./scope.ts";
import type { Scope, Status } from "./scope.ts";

/** @hime5 fu4.values.spaceful Characters that make an unquoted value split into words or glob. */
const SPACEFUL = /[ \t\n*?[]/u;

/** @hime5 fu4.values.word-escape Backslash escape in an unquoted word, removed before judging the value. */
const WORD_ESCAPE = /\\(?<char>.)/gsu;

/** @hime5 fu4.values.string-escape Backslash escapes that double quoted strings honor, removed before judging the value. */
const STRING_ESCAPE = /\\(?<char>[$`"\\\n])/gu;

/** @hime5 fu4.values.variable-name-types Node types that name a shell variable. */
const NAMES = new Set(["variable_name", "special_variable_name"]);

/** @hime5 fu4.values.raw-quote-length Length of the quote around a raw string. */
const QUOTE = 1;

export const literalStatus = (text: string): Status => {
  if (Str.isEmpty(text)) {
    return STATUS.empty;
  }
  if (SPACEFUL.test(text)) {
    return STATUS.dirty;
  }
  return STATUS.clean;
};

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

export const variableOf = (node: SyntaxNode): Option.Option<string> =>
  pipe(node.namedChildren, Arr.findFirst(nameOfChild));

const isUnmodified = (node: SyntaxNode, name: string): boolean =>
  node.type === "simple_expansion" || node.text === `\${${name}}`;

const variableStatus = (scope: Scope, node: SyntaxNode): Status =>
  pipe(
    variableOf(node),
    Option.filter((name) => isUnmodified(node, name)),
    Option.match({
      onNone: (): Status => STATUS.dirty,
      onSome: (name) => valueOf(name)(scope),
    }),
  );

type Rate = (scope: Scope, node: SyntaxNode) => Status;

const wordStatus: Rate = (_scope, node) =>
  literalStatus(Str.replaceAll(WORD_ESCAPE, "$<char>")(node.text));

/** @hime5 fu4.values.raters Raters for each kind of shell value node. */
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

/** @hime5 fu4.values.compound-types Node types whose rating combines their parts. */
const PARTS = new Set(["string", "concatenation"]);

const rated = (scope: Scope, node: SyntaxNode): Status =>
  pipe(
    Option.fromNullishOr(RATES.get(node.type)),
    Option.match({
      onNone: (): Status => STATUS.dirty,
      onSome: (rate) => rate(scope, node),
    }),
  );

export const valueStatus =
  (scope: Scope) =>
  (node: SyntaxNode): Status => {
    if (PARTS.has(node.type)) {
      const partStatus = valueStatus(scope);
      return appendAll(pipe(node.namedChildren, Arr.map(partStatus)));
    }
    return rated(scope, node);
  };

export const isCleanRead =
  (scope: Scope) =>
  (node: SyntaxNode): boolean =>
    pipe(
      variableOf(node),
      Option.exists((name) => valueOf(name)(scope) === "clean"),
    );
