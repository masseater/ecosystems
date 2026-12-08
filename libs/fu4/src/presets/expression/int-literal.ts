import { Option, String as Str } from "effect";

import { quote } from "#/presets/text/index.ts";

/** @hime5 fu4.int-literal.int32-min Smallest integer literal a workflow expression accepts. */
const INT32_MIN = BigInt("-2147483648");

/** @hime5 fu4.int-literal.int32-max Largest integer literal a workflow expression accepts. */
const INT32_MAX = 2_147_483_647n;

/** @hime5 fu4.int-literal.hex Hexadecimal literal syntax. */
const HEX = /^0x[\dA-Fa-f]+$/u;

/** @hime5 fu4.int-literal.octal Octal literal syntax written with a leading zero. */
const OCTAL = /^0[0-7]+$/u;

/** @hime5 fu4.int-literal.decimal Decimal literal syntax without leading zeros. */
const DECIMAL = /^(?:0|[1-9]\d*)$/u;

/** @hime5 fu4.int-literal.i128-max Largest magnitude parsed before a literal counts as invalid syntax rather than out of range. */
const I128_MAX = 170_141_183_460_469_231_731_687_303_715_884_105_727n;

/** @hime5 fu4.int-literal.negative-sign Sign that makes a literal negative. */
const NEGATIVE = "-";

/** @hime5 fu4.int-literal.octal-prefix Prefix BigInt reads octal from, replacing the leading zero. */
const OCTAL_PREFIX = "0o";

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

const fits = (magnitude: bigint): boolean => magnitude <= I128_MAX;

const signed = (text: string, magnitude: bigint): bigint => {
  if (Str.startsWith(NEGATIVE)(text)) {
    return -magnitude;
  }
  return magnitude;
};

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
