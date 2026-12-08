import { Option, String as Str, pipe } from "effect";

/** @hime5 fu4.expression-tree-number.hex-base Base of numbers written with a 0x prefix. */
const HEX = 16;

/** @hime5 fu4.expression-tree-number.octal-base Base of numbers written with a 0o prefix. */
const OCTAL = 8;

/** @hime5 fu4.expression-tree-number.hex-digits Digits allowed after a 0x prefix. */
const HEX_DIGITS = /^[0-9a-fA-F]+$/u;

/** @hime5 fu4.expression-tree-number.octal-digits Digits allowed after a 0o prefix. */
const OCTAL_DIGITS = /^[0-7]+$/u;

/** @hime5 fu4.expression-tree-number.decimal-pattern Shape of a signed decimal literal with an optional fraction and exponent. */
const DECIMAL = /^[+-]?(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)$/u;

/** @hime5 fu4.expression-tree-number.sign-bit First unsigned 32-bit value whose top bit makes it negative when read as a signed integer. */
const SIGNED = 0x80_00_00_00;

/** @hime5 fu4.expression-tree-number.wrap-span Distance a value moves when an unsigned 32-bit integer is reinterpreted as signed. */
const WRAP = 0x1_00_00_00_00;

/** @hime5 fu4.expression-tree-number.max-uint32 Largest prefixed literal accepted, since GitHub reads hex and octal numbers as 32-bit integers. */
const MAX = 4_294_967_295;

/** @hime5 fu4.expression-tree-number.infinity-word Word that spells an infinite number regardless of case or sign. */
const INFINITY = "infinity";

/** @hime5 fu4.expression-tree-number.prefix-width Width of the 0x or 0o marker before the digits. */
const PREFIX = 2;

/** @hime5 fu4.expression-tree-number.blank-value Value an empty or blank string converts to, as in GitHub's expression semantics. */
const ZERO = 0;

const signed32 = (value: number): number => {
  if (value >= SIGNED) {
    return value - WRAP;
  }
  return value;
};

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

const decimal = (text: string): Option.Option<number> =>
  pipe(
    Option.liftPredicate(text, (each) => DECIMAL.test(each)),
    Option.map(Number),
    Option.filter(Number.isFinite),
  );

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

const prefixed = (trimmed: string): number => {
  if (Str.startsWith("0x")(trimmed)) {
    return radix(Str.slice(PREFIX)(trimmed), HEX, HEX_DIGITS);
  }
  if (Str.startsWith("0o")(trimmed)) {
    return radix(Str.slice(PREFIX)(trimmed), OCTAL, OCTAL_DIGITS);
  }
  return infinity(trimmed);
};

export const parseNumber = (text: string): number => {
  const trimmed = Str.trim(text);
  if (Str.isEmpty(trimmed)) {
    return ZERO;
  }
  return Option.getOrElse(decimal(trimmed), () => prefixed(trimmed));
};
