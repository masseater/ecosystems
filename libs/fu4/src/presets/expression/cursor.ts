import { Option, String as Str, pipe } from "effect";

import type { Token, TokenKind } from "#/presets/expression/ast.ts";

/** A position in expression source as offset, line and column. */
export interface Cursor {
  readonly offset: number;
  readonly line: number;
  readonly column: number;
}

/** Source being lexed with the position the current token starts at. */
export interface Scan {
  readonly src: string;
  readonly start: Cursor;
}

/**
 * Number lines and columns start from and advance by.
 * @hime5 fu4.cursor.first
 */
const FIRST = 1;

/**
 * Character that moves the position to the next line.
 * @hime5 fu4.cursor.newline
 */
const NEWLINE = "\n";

/**
 * Position at the start of the source.
 * @hime5 fu4.cursor.origin
 */
export const ORIGIN: Cursor = { offset: 0, line: FIRST, column: FIRST };

/** Reads the code point at a position, or nothing at the end. */
export const peek =
  (src: string) =>
  (at: Cursor): Option.Option<string> =>
    pipe(
      Str.codePointAt(at.offset)(src),
      Option.map((point) => String.fromCodePoint(point)),
    );

/** Position past a character, moving to the next line after a newline. */
const after = (at: Cursor, char: string): Cursor => {
  if (char === NEWLINE) {
    return { offset: at.offset + char.length, line: at.line + FIRST, column: FIRST };
  }
  return { offset: at.offset + char.length, line: at.line, column: at.column + FIRST };
};

/** Moves past the character at a position, staying put at the end. */
export const advance =
  (src: string) =>
  (at: Cursor): Cursor =>
    pipe(peek(src)(at), Option.match({ onNone: () => at, onSome: (char) => after(at, char) }));

/** Tests that a looked-up character is exactly the expected one. */
export const isChar =
  (expected: string) =>
  (char: Option.Option<string>): boolean =>
    Option.exists(char, (found) => found === expected);

/** Makes a character class test from a pattern. */
const tested =
  (pattern: RegExp) =>
  (char: Option.Option<string>): boolean =>
    Option.exists(char, (found) => pattern.test(found));

/** Tests for an ASCII letter. */
export const isAlpha = tested(/^[A-Za-z]$/u);

/** Tests for a decimal digit. */
export const isDigit = tested(/^\d$/u);

/** Tests for a hexadecimal digit. */
export const isHex = tested(/^[\dA-Fa-f]$/u);

/** Tests for an ASCII letter or decimal digit. */
export const isAlnum = tested(/^[\dA-Za-z]$/u);

/** Source text from the token start to a position. */
export const textOf =
  (scan: Scan) =>
  (end: Cursor): string =>
    Str.slice(scan.start.offset, end.offset)(scan.src);

/** Builds a token of a kind spanning from the token start to a position. */
export const tokenAt =
  (scan: Scan) =>
  (kind: TokenKind, end: Cursor): Token => ({
    kind,
    value: textOf(scan)(end),
    line: scan.start.line,
    column: scan.start.column,
  });
