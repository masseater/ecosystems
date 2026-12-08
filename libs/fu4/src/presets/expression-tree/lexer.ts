import { Array as Arr, Option, Result, String as Str, pipe } from "effect";

import { parseNumber } from "./number.ts";

/** Kinds of token an Actions expression is made of. */
export type Tok =
  | "("
  | ")"
  | "["
  | "]"
  | ","
  | "."
  | "*"
  | "!"
  | "!="
  | "=="
  | ">"
  | ">="
  | "<"
  | "<="
  | "&&"
  | "||"
  | "number"
  | "string"
  | "ident"
  | "true"
  | "false"
  | "null";

/** One lexed piece of an expression with its source range, numeric value and identifier text. */
export interface Token {
  readonly tok: Tok;
  readonly start: number;
  readonly end: number;
  readonly value: number;
  readonly text: string;
}

/** Why the source could not be split into tokens, and at which offset. */
export interface LexError {
  readonly message: string;
  readonly offset: number;
}

/** Outcome of reading one token. */
type Lexed = Result.Result<Token, LexError>;

/**
 * Width of one character, the step the lexer advances by.
 * @hime5 fu4.expression-tree-lexer.next
 */
const NEXT = 1;

/**
 * Width of a two-character operator or an escaped quote.
 * @hime5 fu4.expression-tree-lexer.pair-width
 */
const PAIR = 2;

/**
 * Numeric value given to tokens that are not numbers, and the source start.
 * @hime5 fu4.expression-tree-lexer.no-value
 */
const NO_VALUE = 0;

/**
 * Character that delimits string literals and, doubled, escapes itself.
 * @hime5 fu4.expression-tree-lexer.quote
 */
const QUOTE = "'";

/**
 * Characters skipped between tokens.
 * @hime5 fu4.expression-tree-lexer.whitespace
 */
const WHITESPACE = new Set([" ", "\t", "\n", "\f", "\r"]);

/**
 * Punctuation that ends a word or number, besides whitespace.
 * @hime5 fu4.expression-tree-lexer.boundary
 */
const BOUNDARY = new Set(["(", ")", "[", "]", ",", ".", "!", "<", ">", "=", "&", "|"]);

/**
 * Characters that always form a token on their own.
 * @hime5 fu4.expression-tree-lexer.single-tokens
 */
const SINGLE: ReadonlyMap<string, Tok> = new Map<string, Tok>([
  ["(", "("],
  [")", ")"],
  ["[", "["],
  ["]", "]"],
  [",", ","],
  ["*", "*"],
]);

/**
 * Operator characters that may pair with a second one, with the token for each form and the error
 * when the lone form is invalid.
 * @hime5 fu4.expression-tree-lexer.paired-operators
 */
const PAIRED: Readonly<Record<string, readonly [Tok, Tok | "error", string]>> = {
  "!": ["!=", "!", ""],
  "<": ["<=", "<", ""],
  ">": [">=", ">", ""],
  "=": ["==", "error", "expected `==`"],
  "&": ["&&", "error", "expected `&&`"],
  "|": ["||", "error", "expected `||`"],
};

/**
 * Tokens after which a dot reads as property access rather than the start of a number.
 * @hime5 fu4.expression-tree-lexer.dot-after
 */
const DOT_AFTER = new Set<Tok>(["ident", "]", ")", "*"]);

/**
 * Characters that begin a numeric literal.
 * @hime5 fu4.expression-tree-lexer.number-start
 */
const NUMBER_START = /^[.+\-0-9]$/u;

/**
 * Shape of a valid identifier, which may contain dashes.
 * @hime5 fu4.expression-tree-lexer.identifier
 */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_-]*$/u;

/**
 * Words that lex as literal tokens rather than identifiers.
 * @hime5 fu4.expression-tree-lexer.keywords
 */
const KEYWORDS: Readonly<Record<string, Tok>> = { true: "true", false: "false", null: "null" };

/**
 * Words that lex as the non-finite numbers NaN and Infinity.
 * @hime5 fu4.expression-tree-lexer.special-numbers
 */
const SPECIAL_NUMBERS: Readonly<Record<string, number>> = {
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
};

/** Gives the character at an index, empty past the end. */
const charAt =
  (src: string) =>
  (index: number): string =>
    Option.getOrElse(Str.charAt(index)(src), () => "");

/** Tells whether a character ends a word. */
const isBoundary = (char: string): boolean => WHITESPACE.has(char) || BOUNDARY.has(char);

/** Makes a token with no value or text. */
const simple = (tok: Tok, start: number, end: number): Token => ({
  tok,
  start,
  end,
  value: NO_VALUE,
  text: "",
});

/** Finds where a run of characters accepted by a test ends. */
const runEnd = (src: string, from: number, keep: (char: string) => boolean): number => {
  let end = from;
  while (end < src.length && keep(charAt(src)(end))) {
    end += NEXT;
  }
  return end;
};

/** Finds the end of a string literal, stepping over doubled quotes. */
const stringEnd = (src: string, start: number): Option.Option<number> => {
  const at = charAt(src);
  let index = start + NEXT;
  while (index < src.length) {
    if (at(index) === QUOTE && at(index + NEXT) === QUOTE) {
      index += PAIR;
    } else if (at(index) === QUOTE) {
      return Option.some(index + NEXT);
    } else {
      index += NEXT;
    }
  }
  return Option.none();
};

/** Reads a quoted string, failing when it is not closed. */
const lexString = (src: string, start: number): Lexed =>
  stringEnd(src, start).pipe(
    Option.map((end) => simple("string", start, end)),
    Result.fromOption(() => ({ message: "unterminated string literal", offset: start })),
  );

/** Reads a numeric literal, failing when its text is not a valid number. */
const lexNumber = (src: string, start: number): Lexed => {
  const end = runEnd(src, start, (char) => !isBoundary(char) || char === ".");
  const value = parseNumber(Str.slice(start, end)(src));
  if (Number.isNaN(value)) {
    return Result.fail({ message: "invalid numeric literal", offset: start });
  }
  return Result.succeed({ tok: "number", start, end, value, text: "" });
};

/** Classifies a word as a literal keyword, a special number or an identifier. */
const keywordToken = (lexeme: string, start: number, end: number): Token => {
  const keyword = Option.fromNullishOr(KEYWORDS[lexeme]);
  if (Option.isSome(keyword)) {
    return simple(keyword.value, start, end);
  }
  const special = Option.fromNullishOr(SPECIAL_NUMBERS[lexeme]);
  if (Option.isSome(special)) {
    return { tok: "number", start, end, value: special.value, text: "" };
  }
  return { tok: "ident", start, end, value: NO_VALUE, text: lexeme };
};

/** Reads a word, keeping it a plain identifier after a dot so keywords can be property names. */
const lexIdentifier = (src: string, start: number, previous: Option.Option<Tok>): Lexed => {
  const end = runEnd(src, start, (char) => !isBoundary(char));
  const lexeme = Str.slice(start, end)(src);
  if (!IDENTIFIER.test(lexeme)) {
    return Result.fail({ message: "unexpected symbol", offset: start });
  }
  if (Option.contains(previous, ".")) {
    return Result.succeed({ tok: "ident", start, end, value: NO_VALUE, text: lexeme });
  }
  return Result.succeed(keywordToken(lexeme, start, end));
};

/** Reads a one- or two-character operator. */
const lexPaired = (src: string, start: number): Option.Option<Lexed> =>
  pipe(
    Option.fromNullishOr(PAIRED[charAt(src)(start)]),
    Option.map(([double, single, message]): Lexed => {
      if (charAt(src)(start + NEXT) === charAt(double)(NEXT)) {
        return Result.succeed(simple(double, start, start + PAIR));
      }
      if (single === "error") {
        return Result.fail({ message, offset: start });
      }
      return Result.succeed(simple(single, start, start + NEXT));
    }),
  );

/** Reads a dot as property access when it follows something that can have properties. */
const lexDot = (start: number, previous: Option.Option<Tok>): Option.Option<Lexed> =>
  Option.map(
    pipe(
      previous,
      Option.filter((tok) => DOT_AFTER.has(tok)),
    ),
    () => Result.succeed(simple(".", start, start + NEXT)),
  );

/** Reads punctuation, an operator, a string or an access dot when one starts here. */
const lexSymbol = (
  src: string,
  start: number,
  previous: Option.Option<Tok>,
): Option.Option<Lexed> => {
  const char = charAt(src)(start);
  return pipe(
    Option.fromNullishOr(SINGLE.get(char)),
    Option.map((tok) => Result.succeed(simple(tok, start, start + NEXT))),
    Option.orElse(() => lexPaired(src, start)),
    Option.orElse(() =>
      Option.map(
        Option.liftPredicate(char, (each) => each === QUOTE),
        () => lexString(src, start),
      ),
    ),
    Option.orElse(() =>
      Option.flatMap(
        Option.liftPredicate(char, (each) => each === "."),
        () => lexDot(start, previous),
      ),
    ),
  );
};

/** Reads the next token, falling back to a number or a word. */
const lexOne = (src: string, start: number, previous: Option.Option<Tok>): Lexed =>
  Option.getOrElse(lexSymbol(src, start, previous), () => {
    if (NUMBER_START.test(charAt(src)(start))) {
      return lexNumber(src, start);
    }
    return lexIdentifier(src, start, previous);
  });

/** Splits an expression's source into tokens, stopping at the first error. */
export const lex = (src: string): Result.Result<readonly Token[], LexError> => {
  const tokens: Token[] = [];
  for (let start = runEnd(src, NO_VALUE, (char) => WHITESPACE.has(char)); start < src.length;) {
    const previous = Option.map(Arr.last(tokens), (token) => token.tok);
    const result = lexOne(src, start, previous);
    if (Result.isFailure(result)) {
      return Result.fail(result.failure);
    }
    tokens.push(result.success);
    start = runEnd(src, result.success.end, (char) => WHITESPACE.has(char));
  }
  return Result.succeed(tokens);
};
