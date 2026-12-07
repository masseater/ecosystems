import { Option, String as Str, pipe } from "effect";

/**
 * Base of numbers written with a 0x prefix.
 * @hime5 fu4.expression-tree-number.hex-base
 */
const HEX = 16;

/**
 * Base of numbers written with a 0o prefix.
 * @hime5 fu4.expression-tree-number.octal-base
 */
const OCTAL = 8;

/**
 * Digits allowed after a 0x prefix.
 * @hime5 fu4.expression-tree-number.hex-digits
 */
const HEX_DIGITS = /^[0-9a-fA-F]+$/u;

/**
 * Digits allowed after a 0o prefix.
 * @hime5 fu4.expression-tree-number.octal-digits
 */
const OCTAL_DIGITS = /^[0-7]+$/u;

/**
 * Shape of a signed decimal literal with an optional fraction and exponent.
 * @hime5 fu4.expression-tree-number.decimal-pattern
 */
const DECIMAL = /^[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)$/u;

/**
 * First unsigned 32-bit value whose top bit makes it negative when read as a signed integer.
 * @hime5 fu4.expression-tree-number.sign-bit
 */
const SIGNED = 0x80_00_00_00;

/**
 * Distance a value moves when an unsigned 32-bit integer is reinterpreted as signed.
 * @hime5 fu4.expression-tree-number.wrap-span
 */
const WRAP = 0x1_00_00_00_00;

/**
 * Largest prefixed literal accepted, since GitHub reads hex and octal numbers as 32-bit integers.
 * @hime5 fu4.expression-tree-number.max-uint32
 */
const MAX = 4_294_967_295;

/**
 * Word that spells an infinite number regardless of case or sign.
 * @hime5 fu4.expression-tree-number.infinity-word
 */
const INFINITY = "infinity";

/**
 * Width of the 0x or 0o marker before the digits.
 * @hime5 fu4.expression-tree-number.prefix-width
 */
const PREFIX = 2;

/**
 * Value an empty or blank string converts to, as in GitHub's expression semantics.
 * @hime5 fu4.expression-tree-number.blank-value
 */
const ZERO = 0;

/** Reinterprets an unsigned 32-bit value as a two's complement signed integer. */
const signed32 = (value: number): number => {
  if (value >= SIGNED) {
    return value - WRAP;
  }
  return value;
};

/** Reads prefixed digits in a base, giving NaN for bad digits or values past 32 bits. */
const radix = (digits: string, base: number, pattern: RegExp): number => {
  if (!pattern.test(digits)) {
    return Number.NaN;
  }
  const value = Number.parseInt(digits, base);
  if (value > MAX) {
    return Number.NaN;
  }
  return signed32(value);
};

/** Reads a plain decimal literal when the text is one and finite. */
const decimal = (text: string): Option.Option<number> =>
  pipe(
    Option.liftPredicate(text, (each) => DECIMAL.test(each)),
    Option.map(Number),
    Option.filter(Number.isFinite),
  );

/** Reads a signed infinity word, or NaN when the text is not one. */
const infinity = (text: string): number => {
  const unsigned = Str.replace(/^[+-]/u, "")(text);
  if (Str.toLowerCase(unsigned) !== INFINITY) {
    return Number.NaN;
  }
  if (Str.startsWith("-")(text)) {
    return Number.NEGATIVE_INFINITY;
  }
  return Number.POSITIVE_INFINITY;
};

/** Reads hex, octal or infinity forms that the decimal reader does not take. */
const prefixed = (trimmed: string): number => {
  if (Str.startsWith("0x")(trimmed)) {
    return radix(Str.slice(PREFIX)(trimmed), HEX, HEX_DIGITS);
  }
  if (Str.startsWith("0o")(trimmed)) {
    return radix(Str.slice(PREFIX)(trimmed), OCTAL, OCTAL_DIGITS);
  }
  return infinity(trimmed);
};

/** Converts text to a number the way GitHub Actions expressions coerce strings. */
export const parseNumber = (text: string): number => {
  const trimmed = Str.trim(text);
  if (Str.isEmpty(trimmed)) {
    return ZERO;
  }
  return Option.getOrElse(decimal(trimmed), () => prefixed(trimmed));
};
