import { Option, String as Str } from "effect";

import { quote } from "#/presets/text/index.ts";

/**
 * Smallest integer literal a workflow expression accepts.
 * @hime5 fu4.int-literal.int32-min
 */
const INT32_MIN = BigInt("-2147483648");

/**
 * Largest integer literal a workflow expression accepts.
 * @hime5 fu4.int-literal.int32-max
 */
const INT32_MAX = 2_147_483_647n;

/**
 * Hexadecimal literal syntax.
 * @hime5 fu4.int-literal.hex
 */
const HEX = /^0x[\dA-Fa-f]+$/u;

/**
 * Octal literal syntax written with a leading zero.
 * @hime5 fu4.int-literal.octal
 */
const OCTAL = /^0[0-7]+$/u;

/**
 * Decimal literal syntax without leading zeros.
 * @hime5 fu4.int-literal.decimal
 */
const DECIMAL = /^(?:0|[1-9]\d*)$/u;

/**
 * Largest magnitude parsed before a literal counts as invalid syntax rather than out of range.
 * @hime5 fu4.int-literal.i128-max
 */
const I128_MAX = 170_141_183_460_469_231_731_687_303_715_884_105_727n;

/**
 * Sign that makes a literal negative.
 * @hime5 fu4.int-literal.negative-sign
 */
const NEGATIVE = "-";

/**
 * Prefix BigInt reads octal from, replacing the leading zero.
 * @hime5 fu4.int-literal.octal-prefix
 */
const OCTAL_PREFIX = "0o";

/** Parses an unsigned literal in hexadecimal, octal or decimal form. */
const magnitudeOf = (body: string): Option.Option<bigint> => {
  if (HEX.test(body)) {
    return Option.some(BigInt(body));
  }
  if (OCTAL.test(body)) {
    return Option.some(BigInt(Str.replace(/^0/u, OCTAL_PREFIX)(body)));
  }
  if (DECIMAL.test(body)) {
    return Option.some(BigInt(body));
  }
  return Option.none();
};

/**
 * Tells whether a magnitude can be parsed at all, mirroring the parser's syntax error past that
 * size.
 */
const fits = (magnitude: bigint): boolean => magnitude <= I128_MAX;

/** Applies the literal's sign to its magnitude. */
const signed = (text: string, magnitude: bigint): bigint => {
  if (Str.startsWith(NEGATIVE)(text)) {
    return -magnitude;
  }
  return magnitude;
};

/**
 * Reports an integer literal that is malformed or outside the 32-bit range, with the message the
 * reference parser gives.
 */
export const intLiteralError = (text: string): Option.Option<string> => {
  const body = Str.replace(/^-/u, "")(text);
  const magnitude = Option.filter(magnitudeOf(body), fits);
  if (Option.isNone(magnitude)) {
    return Option.some(`strconv.ParseInt: parsing ${quote(text)}: invalid syntax`);
  }
  const value = signed(text, magnitude.value);
  if (value < INT32_MIN || value > INT32_MAX) {
    return Option.some(`strconv.ParseInt: parsing ${quote(text)}: value out of range`);
  }
  return Option.none();
};
