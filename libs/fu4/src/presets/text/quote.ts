import {
  Array as Arr,
  Number as Num,
  Option,
  Order,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

/** @hime5 fu4.text-quote.escapes Backslash escapes Go's strconv.Quote writes for control characters and the backslash. */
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

/** @hime5 fu4.text-quote.ascii-end Code points below this are escaped with two hex digits. */
const ASCII_END = 0x80;

/** @hime5 fu4.text-quote.bmp-end Code points below this, past ASCII, are escaped with four hex digits. */
const BMP_END = 0x1_00_00;

/** @hime5 fu4.text-quote.byte-digits Hex digit count of an escape for an ASCII character. */
const BYTE_DIGITS = 2;

/** @hime5 fu4.text-quote.short-digits Hex digit count of an escape for a character in the Basic Multilingual Plane. */
const SHORT_DIGITS = 4;

/** @hime5 fu4.text-quote.long-digits Hex digit count of an escape for a character beyond the Basic Multilingual Plane. */
const LONG_DIGITS = 8;

/** @hime5 fu4.text-quote.hex-radix Radix that escaped code points are written in. */
const HEX = 16;

/** @hime5 fu4.text-quote.first Index of the code point read from a single character, and the fallback when none is read. */
const FIRST = 0;

/** @hime5 fu4.text-quote.unprintable Characters Go treats as not printable and so escapes inside quotes. */
const UNPRINTABLE = /[\p{Cc}\p{Z}\uFEFF\uFFF9-\uFFFB\uE000-\uF8FF\u2028\u2029]/u;

/** @hime5 fu4.text-quote.space Plain space, the one separator character left unescaped. */
const SPACE = " ";

/** @hime5 fu4.text-quote.separator Text placed between quoted items in a list. */
const SEPARATOR = ", ";

const hex = (code: number, digits: number): string => Str.padStart(digits, "0")(code.toString(HEX));

const unicodeEscape = (code: number): string => {
  if (code < ASCII_END) {
    return `\\x${hex(code, BYTE_DIGITS)}`;
  }
  if (code < BMP_END) {
    return `\\u${hex(code, SHORT_DIGITS)}`;
  }
  return `\\U${hex(code, LONG_DIGITS)}`;
};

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

export const codePoints = (text: string): readonly string[] => {
  const points: string[] = [];
  for (const point of text) {
    points.push(point);
  }
  return points;
};

const escaped = (text: string, delimiter: string): string =>
  pipe(codePoints(text), Arr.map(escapeChar(delimiter)), Arr.join(""));

export const quote = (text: string): string => `"${escaped(text, '"')}"`;

export const quoteChar = (character: string): string => `'${escaped(character, "'")}'`;

export const quotes = (items: readonly string[]): string =>
  pipe(items, Arr.map(quote), Arr.join(SEPARATOR));

export const sortedQuotes = (items: readonly string[]): string =>
  quotes(Arr.sort(items, Order.String));

/** @hime5 fu4.text-quote.teen-start First remainder modulo one hundred that takes the th suffix despite its last digit. */
const TEEN_START = 11;

/** @hime5 fu4.text-quote.teen-end Last remainder modulo one hundred that takes the th suffix despite its last digit. */
const TEEN_END = 13;

/** @hime5 fu4.text-quote.ten Divisor giving the last digit that picks an English ordinal suffix. */
const TEN = 10;

/** @hime5 fu4.text-quote.hundred Divisor giving the last two digits, used to spot eleventh through thirteenth. */
const HUNDRED = 100;

/** @hime5 fu4.text-quote.ordinal-suffixes English ordinal suffixes for numbers ending in one, two and three. */
const SUFFIXES: Readonly<Record<string, string>> = { 1: "st", 2: "nd", 3: "rd" };

export const ordinal = (value: number): string => {
  const teen = Num.between(value % HUNDRED, { minimum: TEEN_START, maximum: TEEN_END });
  if (teen) {
    return `${String(value)}th`;
  }
  return `${String(value)}${Option.getOrElse(Rec.get(SUFFIXES, String(value % TEN)), () => "th")}`;
};
