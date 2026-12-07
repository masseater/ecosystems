import { Array as Arr, Function as Fn, Option, Result, String as Str, pipe } from "effect";

import type { BinaryOp, Literal, Spanned, Expr } from "#/presets/expression-tree/types.ts";

import type { Tok, Token } from "./lexer.ts";

/** Why an expression could not be parsed. */
export interface ParseError {
  readonly message: string;
}

/**
 * Reading position over the token list, with helpers to peek, consume and expect tokens and to span
 * the source.
 */
export interface Cursor {
  readonly peek: (at: At) => Option.Option<Token>;
  readonly isAt: (at: At, tok: Tok) => boolean;
  readonly bump: (at: At) => Parsed<Token>;
  readonly expect: (tok: Tok, message: string) => (at: At) => Parsed<Token>;
  readonly spanned: (start: number, end: number, expr: Expr) => Spanned;
  readonly stringValue: (token: Token) => string;
}

/**
 * Token reader that can also parse a whole subexpression, handed to the parsers of each grammar
 * part.
 */
export interface Context extends Cursor {
  readonly expr: (at: At, minimum: number) => Parsed<Spanned>;
}

/** Token index paired with how much nesting depth remains. */
export interface At {
  readonly pos: number;
  readonly depth: number;
}

/** A parsed value and where the parse continues after it. */
export interface Step<Value> {
  readonly value: Value;
  readonly at: At;
}

/** Outcome of parsing one grammar part: a step forward, or an error. */
export type Parsed<Value> = Result.Result<Step<Value>, ParseError>;

/**
 * Deepest nesting an expression may reach, so a hostile expression cannot exhaust the stack.
 * @hime5 fu4.expression-tree-parser.nesting-budget
 */
export const BUDGET = 50;

/**
 * Parameter count of the data-first forms of the dual helpers.
 * @hime5 fu4.expression-tree-parser.dual-arity
 */
const DATA_FIRST = 2;

/**
 * Step from one token to the following one.
 * @hime5 fu4.expression-tree-parser.next
 */
export const NEXT = 1;

/**
 * Index of the first token.
 * @hime5 fu4.expression-tree-parser.start
 */
export const START = 0;

/**
 * Binding power that accepts any operator, and the depth at which nesting is exhausted.
 * @hime5 fu4.expression-tree-parser.lowest
 */
export const LOWEST = 0;

/**
 * Width of the quote on each side of a string literal.
 * @hime5 fu4.expression-tree-parser.quote-width
 */
const QUOTE_WIDTH = 1;

/**
 * Binding power of logical or, the loosest operator.
 * @hime5 fu4.expression-tree-parser.or-precedence
 */
export const OR = 1;

/**
 * Binding power of logical and, binding tighter than or.
 * @hime5 fu4.expression-tree-parser.and-precedence
 */
export const AND = 2;

/**
 * Binding power of equal and not-equal comparisons.
 * @hime5 fu4.expression-tree-parser.equality-precedence
 */
export const EQUALITY = 3;

/**
 * Binding power of ordering comparisons, the tightest binary operators.
 * @hime5 fu4.expression-tree-parser.comparison-precedence
 */
export const COMPARISON = 4;

/**
 * Operator and binding power that each binary token stands for.
 * @hime5 fu4.expression-tree-parser.binary-operators
 */
export const BINARY: Partial<Readonly<Record<Tok, readonly [BinaryOp, number]>>> = {
  "||": ["or", OR],
  "&&": ["and", AND],
  "==": ["eq", EQUALITY],
  "!=": ["neq", EQUALITY],
  ">": ["gt", COMPARISON],
  ">=": ["ge", COMPARISON],
  "<": ["lt", COMPARISON],
  "<=": ["le", COMPARISON],
};

/**
 * Literal value that each keyword token stands for.
 * @hime5 fu4.expression-tree-parser.keyword-literals
 */
export const LITERALS: Partial<Readonly<Record<Tok, Literal>>> = {
  true: { kind: "boolean", value: true },
  false: { kind: "boolean", value: false },
  null: { kind: "null" },
};

/** Pairs a parsed value with the position after it. */
export const stepOf: {
  (at: At): <Value>(value: Value) => Step<Value>;
  <Value>(value: Value, at: At): Step<Value>;
} = Fn.dual(DATA_FIRST, <Value>(value: Value, at: At): Step<Value> => ({ value, at }));

/** Spends one level of nesting budget, failing once none is left. */
const deeper = (at: At): Result.Result<At, ParseError> => {
  if (at.depth === LOWEST) {
    return Result.fail({ message: "expression exceeds maximum recursion depth" });
  }
  return Result.succeed({ pos: at.pos, depth: at.depth - NEXT });
};

/** Gives back the nesting depth held before a nested parse. */
const restored =
  (depth: number) =>
  <Value>(step: Step<Value>): Step<Value> =>
    stepOf(step.value, { pos: step.at.pos, depth });

/** Parses a nested part with one less level of budget and restores the depth afterwards. */
export const nested: {
  <Value>(parse: (inner: At) => Parsed<Value>): (at: At) => Parsed<Value>;
  <Value>(at: At, parse: (inner: At) => Parsed<Value>): Parsed<Value>;
} = Fn.dual(DATA_FIRST, <Value>(at: At, parse: (inner: At) => Parsed<Value>): Parsed<Value> =>
  pipe(deeper(at), Result.flatMap(parse), Result.map(restored(at.depth))),
);

/** Fails a parse with a message. */
export const failure = <Value>(message: string): Parsed<Value> => Result.fail({ message });

/** Moves past one token, keeping the depth. */
export const advanced = (at: At): At => ({ pos: at.pos + NEXT, depth: at.depth });

/** Wraps a node with its source range and trimmed source text. */
const spannedIn =
  (src: string) =>
  (start: number, end: number, expr: Expr): Spanned => ({
    origin: { start, end, raw: Str.trim(Str.slice(start, end)(src)) },
    expr,
  });

/** Gives the text between a string token's quotes. */
const quotedIn =
  (src: string) =>
  (token: Token): string =>
    Str.slice(token.start + QUOTE_WIDTH, token.end - QUOTE_WIDTH)(src);

/**
 * Error given when the expression stops while a token is still expected.
 * @hime5 fu4.expression-tree-parser.end-error
 */
const END = { message: "unexpected end of expression" };

/** Builds the token reader over the tokens lexed from an expression's source. */
export const cursorOf =
  (src: string) =>
  (tokens: readonly Token[]): Cursor => {
    const peek = (at: At): Option.Option<Token> => Arr.get(tokens, at.pos);
    const isAt = (at: At, tok: Tok): boolean =>
      Option.exists(peek(at), (token) => token.tok === tok);
    const bump = (at: At): Parsed<Token> =>
      peek(at).pipe(
        Option.map((token) => ({ value: token, at: advanced(at) })),
        Result.fromOption(() => END),
      );
    const expect =
      (tok: Tok, message: string) =>
      (at: At): Parsed<Token> => {
        if (!isAt(at, tok)) {
          return failure(message);
        }
        return bump(at);
      };
    const spanned = spannedIn(src);
    const quoted = quotedIn(src);
    const stringValue = (token: Token): string => Str.replaceAll("''", "'")(quoted(token));
    return { peek, isAt, bump, expect, spanned, stringValue };
  };
