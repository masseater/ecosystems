import { Option, Result } from "effect";

import type { ExprError, Token, TokenKind } from "#/presets/expression/ast.ts";
import { TOKEN } from "#/presets/expression/ast.ts";
import { quoteChar } from "#/presets/text/index.ts";

import { advance, isChar, isDigit, isHex, peek, tokenAt } from "./cursor.ts";
import type { Cursor, Scan } from "./cursor.ts";

/**
 * Outcome of lexing one token: the token, where lexing stopped and an error when the input was
 * malformed.
 */
export interface Lexed {
  readonly token: Token;
  readonly end: Cursor;
  readonly error?: ExprError;
}

/** A character the lexer did not expect, with what it was lexing and what it wanted instead. */
export interface Unexpected {
  readonly at: Cursor;
  readonly place: string;
  readonly expected: string;
}

/**
 * Characters the expression lexer expects after an operator start, quoted for error messages.
 * @hime5 fu4.lexed.punctuation
 */
export const PUNCT =
  "''', '}', '(', ')', '[', ']', '.', '!', '<', '>', '=', '&', '|', '*', ',', ' '";

/**
 * Digit range quoted for error messages about numbers.
 * @hime5 fu4.lexed.digits
 */
export const DIGITS = "'0'..'9'";

/**
 * Character people mistake for a string delimiter in workflow expressions.
 * @hime5 fu4.lexed.double-quote
 */
const DOUBLE_QUOTE = '"';

/**
 * Hint added when a double quote appears, telling that only single quotes delimit strings.
 * @hime5 fu4.lexed.double-quote-note
 */
const DOUBLE_QUOTE_NOTE =
  ". do you mean string literals? only single quotes are available for string delimiter";

/** Token marking the end of the input at the current lexing start. */
export const eof = (scan: Scan): Token => ({
  kind: TOKEN.end,
  value: "",
  line: scan.start.line,
  column: scan.start.column,
});

/** Names a character or the end of input for error messages. */
const describe = (char: Option.Option<string>): string =>
  Option.match(char, { onNone: () => "EOF", onSome: (found) => `character ${quoteChar(found)}` });

/** Extra hint for an unexpected character, given only for a double quote. */
const noteOf = (char: Option.Option<string>): string => {
  if (isChar(DOUBLE_QUOTE)(char)) {
    return DOUBLE_QUOTE_NOTE;
  }
  return "";
};

/** Stops lexing with an error message located at a cursor. */
export const failedAt =
  (scan: Scan) =>
  (at: Cursor, message: string): Lexed => ({
    token: eof(scan),
    end: at,
    error: { message, line: at.line, column: at.column },
  });

/**
 * Stops lexing with a message naming the character found, the construct being lexed and what was
 * expected.
 */
export const unexpected =
  (scan: Scan) =>
  ({ at, place, expected }: Unexpected): Lexed => {
    const char = peek(scan.src)(at);
    return failedAt(scan)(
      at,
      `got unexpected ${describe(char)} while lexing ${place}, expecting ${expected}${noteOf(char)}`,
    );
  };

/** Completes a token of a given kind that ends at a cursor. */
export const finished =
  (scan: Scan) =>
  (kind: TokenKind, end: Cursor): Lexed => ({ token: tokenAt(scan)(kind, end), end });

/** Moves a cursor forward over characters that pass a test. */
export const skipWhile =
  (test: (char: Option.Option<string>) => boolean) =>
  (src: string) =>
  (from: Cursor): Cursor => {
    let at = from;
    while (test(peek(src)(at))) {
      at = advance(src)(at);
    }
    return at;
  };

/** Reads one or more characters of a class, failing with what was expected when none is there. */
const runFrom =
  (accepts: (char: Option.Option<string>) => boolean, expected: string) =>
  (place: string) =>
  (scan: Scan) =>
  (at: Cursor): Result.Result<Cursor, Lexed> => {
    if (!accepts(peek(scan.src)(at))) {
      return Result.fail(unexpected(scan)({ at, place, expected }));
    }
    return Result.succeed(skipWhile(accepts)(scan.src)(at));
  };

/** Reads a run of decimal digits inside a number literal. */
export const digitsFrom = runFrom(isDigit, DIGITS);

/** Reads a run of hexadecimal digits after a 0x prefix. */
export const hexDigitsFrom = runFrom(isHex, `${DIGITS}, 'a'..'f', 'A'..'F'`);

/** Skips one character when it is the given one, as for an optional sign or exponent marker. */
export const optionally =
  (char: string) =>
  (scan: Scan) =>
  (at: Cursor): Cursor => {
    if (isChar(char)(peek(scan.src)(at))) {
      return advance(scan.src)(at);
    }
    return at;
  };
