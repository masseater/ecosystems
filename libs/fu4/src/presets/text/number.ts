import { Option, String as Str, pipe } from "effect";

/** @hime5 fu4.text-number.zero Sign boundary and zero fraction digits when formatting floats the way Go prints them. */
const ZERO = 0;

/** @hime5 fu4.text-number.exponent-above Magnitude from which Go switches a float to exponent notation. */
const EXPONENT_ABOVE = 1e21;

/** @hime5 fu4.text-number.exponent-below Magnitude below which a nonzero float is printed in exponent notation, as Go does. */
const EXPONENT_BELOW = 1e-4;

/** @hime5 fu4.text-number.signs Leading run of plus and minus signs stripped before a float literal is examined. */
const SIGNS = /^[+-]*/u;

/** @hime5 fu4.text-number.float-chars Characters a decimal float literal may consist of after its sign. */
const FLOAT_CHARS = /^[\d.eE+-]+$/u;

/** @hime5 fu4.text-number.infinite Lowercase spellings that Go's float parser accepts for infinity. */
const INFINITE = new Set(["inf", "infinity"]);

/** @hime5 fu4.text-number.digits Shape of a decimal integer with an optional sign, as Go's Atoi accepts it. */
const DIGITS = /^[+-]?\d+$/u;

/** @hime5 fu4.text-number.max-signs Most signs a float literal may start with before parsing rejects it. */
const MAX_SIGNS = 1;

/** @hime5 fu4.text-number.int64-min Smallest value a 64-bit signed integer holds, below which Atoi reports out of range. */
const INT64_MIN = BigInt("-9223372036854775808");

/** @hime5 fu4.text-number.int64-max Largest value a 64-bit signed integer holds, above which Atoi reports out of range. */
const INT64_MAX = 9_223_372_036_854_775_807n;

const nonFinite = (value: number): string => {
  if (Number.isNaN(value)) {
    return "NaN";
  }
  if (value < ZERO) {
    return "-inf";
  }
  return "inf";
};

export const goFloat = (value: number): string => {
  if (!Number.isFinite(value)) {
    return nonFinite(value);
  }
  if (Number.isInteger(value) && Math.abs(value) < EXPONENT_ABOVE) {
    return value.toFixed(ZERO);
  }
  if (Math.abs(value) >= EXPONENT_ABOVE || (value !== ZERO && Math.abs(value) < EXPONENT_BELOW)) {
    return value.toExponential();
  }
  return String(value);
};

const infinite = (text: string): number => {
  if (Str.startsWith("-")(text)) {
    return Number.NEGATIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
};

const special = (text: string): Option.Option<number> => {
  const lower = pipe(text, Str.replace(SIGNS, ""), Str.toLowerCase);
  if (INFINITE.has(lower)) {
    return Option.some(infinite(text));
  }
  if (lower === "nan") {
    return Option.some(Number.NaN);
  }
  return Option.none();
};

const plainFloat = (text: string): Option.Option<number> => {
  const body = Str.replace(SIGNS, "")(text);
  const hex = pipe(body, Str.toLowerCase, Str.startsWith("0x"));
  if (
    text.length - body.length > MAX_SIGNS ||
    Str.includes("_")(text) ||
    hex ||
    !FLOAT_CHARS.test(body)
  ) {
    return Option.none();
  }
  return Option.liftPredicate(Number(text), (value) => !Number.isNaN(value));
};

export const parseGoFloat = (text: string): Option.Option<number> =>
  Option.orElse(special(text), () => plainFloat(text));

export type Atoi = number | "invalid syntax" | "value out of range";

export const atoi = (text: string): Atoi => {
  if (!DIGITS.test(text)) {
    return "invalid syntax";
  }
  const value = BigInt(text);
  if (value < INT64_MIN || value > INT64_MAX) {
    return "value out of range";
  }
  return Number(value);
};
