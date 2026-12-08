import { Result, pipe } from "effect";
import type { Option } from "effect";

import type { TokenKind } from "#/presets/expression/ast.ts";
import { TOKEN } from "#/presets/expression/ast.ts";

import { advance, isAlnum, isChar, peek, textOf } from "./cursor.ts";
import type { Cursor, Scan } from "./cursor.ts";
import { PUNCT, digitsFrom, finished, hexDigitsFrom, optionally, unexpected } from "./lexed.ts";
import type { Lexed } from "./lexed.ts";

/** Progress of lexing a number: where it ends so far and whether it has become a float. */
interface Num {
  readonly at: Cursor;
  readonly float: boolean;
}

/** A lexing step that consumes digits from a position, or fails with a lexing error. */
type Digits = (at: Cursor) => Result.Result<Cursor, Lexed>;

/**
 * An optional part of a float, such as the fraction or the exponent: the character that starts it
 * and how its digits are read.
 */
interface FloatPart {
  readonly starts: (char: Option.Option<string>) => boolean;
  readonly digits: (scan: Scan) => Digits;
}

/**
 * Lexes an optional float part when its starting character is next, marking the number as a float.
 */
const floatPart =
  ({ starts, digits }: FloatPart) =>
  (scan: Scan) =>
  (num: Num): Result.Result<Num, Lexed> => {
    if (!starts(peek(scan.src)(num.at))) {
      return Result.succeed(num);
    }
    return pipe(
      advance(scan.src)(num.at),
      digits(scan),
      Result.map((at): Num => ({ at, float: true })),
    );
  };

/** Accepts a single zero, or otherwise digits, since a number may not have leading zeros. */
const zeroOr =
  (scan: Scan, digits: Digits): Digits =>
  (at) => {
    if (isChar("0")(peek(scan.src)(at))) {
      return Result.succeed(advance(scan.src)(at));
    }
    return digits(at);
  };

/** Reads the digits of an exponent after an optional minus sign. */
const exponentDigits =
  (scan: Scan): Digits =>
  (signed) => {
    const digits = digitsFrom("exponent part of float number")(scan);
    return zeroOr(scan, digits)(optionally("-")(scan)(signed));
  };

/** Lexes the decimal fraction after a dot. */
const fraction = floatPart({
  starts: isChar("."),
  digits: digitsFrom("fraction part of float number"),
});

/** Lexes the exponent after an e or E. */
const exponent = floatPart({
  starts: (char) => isChar("e")(char) || isChar("E")(char),
  digits: exponentDigits,
});

/** Rejects a letter or digit right after a number, which would make it an invalid token. */
const trailing =
  (scan: Scan, what: string) =>
  (at: Cursor): Result.Result<Cursor, Lexed> => {
    if (isAlnum(peek(scan.src)(at))) {
      return Result.fail(
        unexpected(scan)({
          at,
          place: `character following ${what} ${textOf(scan)(at)}`,
          expected: PUNCT,
        }),
      );
    }
    return Result.succeed(at);
  };

/** Reads the digits of a hexadecimal integer. */
const hexDigits = hexDigitsFrom("hex integer");

/** Lexes a hexadecimal integer after its 0x prefix. */
const lexHex = (scan: Scan, from: Cursor): Lexed => {
  const digits = pipe(
    zeroOr(scan, hexDigits(scan))(from),
    Result.flatMap(trailing(scan, "hex integer")),
  );
  return Result.match(digits, {
    onFailure: (lexed) => lexed,
    onSuccess: (end) => finished(scan)(TOKEN.integer, end),
  });
};

/** Lexes the integer part of a decimal number. */
const integerOf = (scan: Scan, at: Cursor): Result.Result<Num, Lexed> => {
  const digits = digitsFrom("integer part of number")(scan);
  return pipe(
    zeroOr(scan, digits)(at),
    Result.map((end): Num => ({ at: end, float: false })),
  );
};

/** Token kind of a lexed number: float when it had a fraction or exponent, integer otherwise. */
const kindOf = (num: Num): TokenKind => {
  if (num.float) {
    return TOKEN.float;
  }
  return TOKEN.integer;
};

/** Lexes a decimal number with its integer, optional fraction and optional exponent. */
const lexDecimal = (scan: Scan, at: Cursor): Lexed => {
  const number = pipe(
    integerOf(scan, at),
    Result.flatMap(fraction(scan)),
    Result.flatMap(exponent(scan)),
    Result.flatMap((num) =>
      pipe(
        trailing(scan, "number")(num.at),
        Result.map((end): Num => ({ at: end, float: num.float })),
      ),
    ),
  );
  return Result.match(number, {
    onFailure: (lexed) => lexed,
    onSuccess: (num) => finished(scan)(kindOf(num), num.at),
  });
};

/**
 * Lexes a number token in an expression, with an optional minus sign, as a hexadecimal or decimal
 * number.
 */
export const lexNum = (scan: Scan): Lexed => {
  const at = optionally("-")(scan)(scan.start);
  const next = advance(scan.src)(at);
  if (isChar("0")(peek(scan.src)(at)) && isChar("x")(peek(scan.src)(next))) {
    return lexHex(scan, advance(scan.src)(next));
  }
  return lexDecimal(scan, at);
};
