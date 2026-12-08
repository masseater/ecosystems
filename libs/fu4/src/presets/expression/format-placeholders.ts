import { Array as Arr, Option } from "effect";

import { codePoints } from "#/presets/text/index.ts";

/**
 * Step from one code point to the following one while scanning a format string.
 * @hime5 fu4.format-placeholders.next
 */
const NEXT = 1;

/**
 * Index the scan of a format string starts at.
 * @hime5 fu4.format-placeholders.first
 */
const FIRST = 0;

/**
 * Divisor that tells whether a run of closing braces after a placeholder has an odd count, since a
 * doubled brace is an escape.
 * @hime5 fu4.format-placeholders.odd
 */
const ODD = 2;

/**
 * Matches one decimal digit, the only character allowed between the braces of a placeholder.
 * @hime5 fu4.format-placeholders.digit
 */
const DIGIT = /^\d$/u;

/**
 * Matches the whole digit run of a placeholder index such as the 0 in {0}.
 * @hime5 fu4.format-placeholders.number
 */
const NUMBER = /^\d+$/u;

/**
 * Where the scanner stands in a format string: whether a brace has opened a candidate placeholder
 * and whether it has closed.
 */
interface Scan {
  readonly start: Option.Option<number>;
  readonly end: Option.Option<number>;
}

/**
 * Scan state outside any placeholder, used at the start and after an escaped or broken brace.
 * @hime5 fu4.format-placeholders.idle
 */
const IDLE: Scan = { start: Option.none(), end: Option.none() };

/**
 * Starts a candidate placeholder when the character is an opening brace, and otherwise stays
 * outside one.
 */
const opened = (char: string, index: number): Scan => {
  if (char === "{") {
    return { start: Option.some(index + NEXT), end: Option.none() };
  }
  return IDLE;
};

/**
 * Advances a candidate placeholder by one character, closing it on a brace, dropping it on an
 * escape or a non-digit.
 */
const inside = (start: number, char: string, index: number): Scan => {
  if (char === "{" && index === start) {
    return IDLE;
  }
  if (char === "}") {
    if (index === start) {
      return IDLE;
    }
    return { start: Option.some(start), end: Option.some(index) };
  }
  if (DIGIT.test(char)) {
    return { start: Option.some(start), end: Option.none() };
  }
  return opened(char, index);
};

/** Positions of the digits between the braces of a closed candidate placeholder. */
interface Span {
  readonly start: number;
  readonly end: number;
}

/**
 * Reads the index of a closed candidate when the closing braces after it are not an escape and the
 * digits form a safe integer.
 */
const placeholder = (
  chars: readonly string[],
  span: Span,
  after: number,
): Option.Option<number> => {
  const digits = Arr.join(chars.slice(span.start, span.end), "");
  if (
    (after - span.end) % ODD === NEXT &&
    NUMBER.test(digits) &&
    Number.isSafeInteger(Number(digits))
  ) {
    return Option.some(Number(digits));
  }
  return Option.none();
};

/**
 * Records the index of a just-finished candidate and lets the current character open the next one.
 */
const closed = (
  chars: readonly string[],
  span: Span,
  index: number,
): Scan & { readonly found: Option.Option<number> } => ({
  ...opened(chars[index] ?? "", index),
  found: placeholder(chars, span, index),
});

/**
 * Moves the scan over one character, reporting a placeholder index when one has just been
 * completed.
 */
const step = (
  chars: readonly string[],
  scan: Scan,
  index: number,
): Scan & { readonly found: Option.Option<number> } => {
  const char = chars[index] ?? "";
  if (Option.isNone(scan.start)) {
    return { ...opened(char, index), found: Option.none() };
  }
  if (Option.isNone(scan.end)) {
    return { ...inside(scan.start.value, char, index), found: Option.none() };
  }
  if (char === "}") {
    return { ...scan, found: Option.none() };
  }
  return closed(chars, { start: scan.start.value, end: scan.end.value }, index);
};

/**
 * Collects the indexes that the {N} placeholders of a format() expression string refer to, so
 * arguments can be checked against them.
 */
export const formatPlaceholders = (format: string): ReadonlySet<number> => {
  const chars = codePoints(format);
  const found = new Set<number>();
  let scan = IDLE;
  for (let index = FIRST; index <= chars.length; index += NEXT) {
    const next = step(chars, scan, index);
    for (const value of Option.toArray(next.found)) {
      found.add(value);
    }
    scan = next;
  }
  return found;
};
