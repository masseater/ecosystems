import {
  Array as Arr,
  Number as Num,
  Option,
  Order,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

/**
 * Backslash escapes Go's strconv.Quote writes for control characters and the backslash.
 * @hime5 fu4.text-quote.escapes
 */
const ESCAPES: Readonly<Record<string, string>> = {
  "\u0007": String.raw`\a`,
  "\b": String.raw`\b`,
  "\f": String.raw`\f`,
  "\n": String.raw`\n`,
  "\r": String.raw`\r`,
  "\t": String.raw`\t`,
  "\v": String.raw`\v`,
  "\\": String.raw`\\`,
};

/**
 * Code points below this are escaped with two hex digits.
 * @hime5 fu4.text-quote.ascii-end
 */
const ASCII_END = 0x80;

/**
 * Code points below this, past ASCII, are escaped with four hex digits.
 * @hime5 fu4.text-quote.bmp-end
 */
const BMP_END = 0x1_00_00;

/**
 * Hex digit count of an escape for an ASCII character.
 * @hime5 fu4.text-quote.byte-digits
 */
const BYTE_DIGITS = 2;

/**
 * Hex digit count of an escape for a character in the Basic Multilingual Plane.
 * @hime5 fu4.text-quote.short-digits
 */
const SHORT_DIGITS = 4;

/**
 * Hex digit count of an escape for a character beyond the Basic Multilingual Plane.
 * @hime5 fu4.text-quote.long-digits
 */
const LONG_DIGITS = 8;

/**
 * Radix that escaped code points are written in.
 * @hime5 fu4.text-quote.hex-radix
 */
const HEX = 16;

/**
 * Index of the code point read from a single character, and the fallback when none is read.
 * @hime5 fu4.text-quote.first
 */
const FIRST = 0;

/**
 * Characters Go treats as not printable and so escapes inside quotes.
 * @hime5 fu4.text-quote.unprintable
 */
const UNPRINTABLE = /[\p{Cc}\p{Z}\uFEFF\uFFF9-\uFFFB\uE000-\uF8FF\u2028\u2029]/u;

/**
 * Plain space, the one separator character left unescaped.
 * @hime5 fu4.text-quote.space
 */
const SPACE = " ";

/**
 * Text placed between quoted items in a list.
 * @hime5 fu4.text-quote.separator
 */
const SEPARATOR = ", ";

/** Writes a code point in hexadecimal padded to a fixed width. */
const hex = (code: number, digits: number): string => Str.padStart(digits, "0")(code.toString(HEX));

/** Writes the shortest Go escape for an unprintable code point. */
const unicodeEscape = (code: number): string => {
  if (code < ASCII_END) {
    return `\\x${hex(code, BYTE_DIGITS)}`;
  }
  if (code < BMP_END) {
    return `\\u${hex(code, SHORT_DIGITS)}`;
  }
  return `\\U${hex(code, LONG_DIGITS)}`;
};

/** Escapes one character for a Go-quoted literal with the given delimiter. */
const escapeChar =
  (delimiter: string) =>
  (character: string): string =>
    Option.getOrElse(Rec.get(ESCAPES, character), () => {
      if (character === delimiter) {
        return `\\${character}`;
      }
      if (character !== SPACE && UNPRINTABLE.test(character)) {
        return Str.codePointAt(FIRST)(character).pipe(
          Option.getOrElse(() => FIRST),
          unicodeEscape,
        );
      }
      return character;
    });

/** Splits text into whole Unicode code points instead of UTF-16 units. */
export const codePoints = (text: string): readonly string[] => {
  const points: string[] = [];
  for (const point of text) {
    points.push(point);
  }
  return points;
};

/** Escapes every character of text for a literal closed by the delimiter. */
const escaped = (text: string, delimiter: string): string =>
  pipe(codePoints(text), Arr.map(escapeChar(delimiter)), Arr.join(""));

/** Wraps text in double quotes with Go's %q escaping, as actionlint messages show strings. */
export const quote = (text: string): string => `"${escaped(text, '"')}"`;

/** Wraps a character in single quotes with Go's rune escaping. */
export const quoteChar = (character: string): string => `'${escaped(character, "'")}'`;

/** Joins several double-quoted strings with commas for a message. */
export const quotes = (items: readonly string[]): string =>
  pipe(items, Arr.map(quote), Arr.join(SEPARATOR));

/** Joins double-quoted strings in sorted order so messages are stable. */
export const sortedQuotes = (items: readonly string[]): string =>
  quotes(Arr.sort(items, Order.String));

/**
 * First remainder modulo one hundred that takes the th suffix despite its last digit.
 * @hime5 fu4.text-quote.teen-start
 */
const TEEN_START = 11;

/**
 * Last remainder modulo one hundred that takes the th suffix despite its last digit.
 * @hime5 fu4.text-quote.teen-end
 */
const TEEN_END = 13;

/**
 * Divisor giving the last digit that picks an English ordinal suffix.
 * @hime5 fu4.text-quote.ten
 */
const TEN = 10;

/**
 * Divisor giving the last two digits, used to spot eleventh through thirteenth.
 * @hime5 fu4.text-quote.hundred
 */
const HUNDRED = 100;

/**
 * English ordinal suffixes for numbers ending in one, two and three.
 * @hime5 fu4.text-quote.ordinal-suffixes
 */
const SUFFIXES: Readonly<Record<string, string>> = { 1: "st", 2: "nd", 3: "rd" };

/** Writes a number as an English ordinal such as 1st, 12th or 23rd for messages. */
export const ordinal = (value: number): string => {
  const teen = Num.between(value % HUNDRED, { minimum: TEEN_START, maximum: TEEN_END });
  if (teen) {
    return `${String(value)}th`;
  }
  return `${String(value)}${Option.getOrElse(Rec.get(SUFFIXES, String(value % TEN)), () => "th")}`;
};
