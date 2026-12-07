import { Option, String as Str, pipe } from "effect";

/**
 * Sign boundary and zero fraction digits when formatting floats the way Go prints them.
 * @hime5 fu4.text-number.zero
 */
const ZERO = 0;

/**
 * Magnitude from which Go switches a float to exponent notation.
 * @hime5 fu4.text-number.exponent-above
 */
const EXPONENT_ABOVE = 1e21;

/**
 * Magnitude below which a nonzero float is printed in exponent notation, as Go does.
 * @hime5 fu4.text-number.exponent-below
 */
const EXPONENT_BELOW = 1e-4;

/**
 * Leading run of plus and minus signs stripped before a float literal is examined.
 * @hime5 fu4.text-number.signs
 */
const SIGNS = /^[+-]*/u;

/**
 * Characters a decimal float literal may consist of after its sign.
 * @hime5 fu4.text-number.float-chars
 */
const FLOAT_CHARS = /^[\d.eE+-]+$/u;

/**
 * Lowercase spellings that Go's float parser accepts for infinity.
 * @hime5 fu4.text-number.infinite
 */
const INFINITE = new Set(["inf", "infinity"]);

/**
 * Shape of a decimal integer with an optional sign, as Go's Atoi accepts it.
 * @hime5 fu4.text-number.digits
 */
const DIGITS = /^[+-]?\d+$/u;

/**
 * Most signs a float literal may start with before parsing rejects it.
 * @hime5 fu4.text-number.max-signs
 */
const MAX_SIGNS = 1;

/**
 * Smallest value a 64-bit signed integer holds, below which Atoi reports out of range.
 * @hime5 fu4.text-number.int64-min
 */
const INT64_MIN = BigInt("-9223372036854775808");

/**
 * Largest value a 64-bit signed integer holds, above which Atoi reports out of range.
 * @hime5 fu4.text-number.int64-max
 */
const INT64_MAX = 9_223_372_036_854_775_807n;

/** Spells NaN and the infinities the way Go prints them. */
const nonFinite = (value: number): string => {
  if (Number.isNaN(value)) {
    return "NaN";
  }
  if (value < ZERO) {
    return "-inf";
  }
  return "inf";
};

/** Prints a number as Go's default float formatting does, so messages match actionlint's output. */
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

/** Picks positive or negative infinity from the sign of the literal. */
const infinite = (text: string): number => {
  if (Str.startsWith("-")(text)) {
    return Number.NEGATIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
};

/** Reads the infinity and NaN spellings that Go's float parser accepts. */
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

/**
 * Reads a decimal float literal, rejecting hex, underscores and repeated signs as Go's parser does.
 */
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

/** Parses text as Go's ParseFloat would, giving nothing when Go would fail. */
export const parseGoFloat = (text: string): Option.Option<number> =>
  Option.orElse(special(text), () => plainFloat(text));

/** Result of integer parsing: the value, or the error Go's Atoi would give. */
export type Atoi = number | "invalid syntax" | "value out of range";

/**
 * Parses a decimal integer as Go's strconv.Atoi does, reporting syntax and range errors with its
 * wording.
 */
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
