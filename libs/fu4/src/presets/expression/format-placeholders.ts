import { Array as Arr, Option } from "effect";

import { codePoints } from "#/presets/text/index.ts";

/** @hime5 fu4.format-placeholders.next Step from one code point to the following one while scanning a format string. */
const NEXT = 1;

/** @hime5 fu4.format-placeholders.first Index the scan of a format string starts at. */
const FIRST = 0;

/** @hime5 fu4.format-placeholders.odd Divisor that tells whether a run of closing braces after a placeholder has an odd count, since a doubled brace is an escape. */
const ODD = 2;

/** @hime5 fu4.format-placeholders.digit Matches one decimal digit, the only character allowed between the braces of a placeholder. */
const DIGIT = /^\d$/u;

/** @hime5 fu4.format-placeholders.number Matches the whole digit run of a placeholder index such as the 0 in {0}. */
const NUMBER = /^\d+$/u;

interface Scan {
  readonly start: Option.Option<number>;
  readonly end: Option.Option<number>;
}

/** @hime5 fu4.format-placeholders.idle Scan state outside any placeholder, used at the start and after an escaped or broken brace. */
const IDLE: Scan = { start: Option.none(), end: Option.none() };

const opened = (char: string, index: number): Scan => {
  if (char === "{") {
    return { start: Option.some(index + NEXT), end: Option.none() };
  }
  return IDLE;
};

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

interface Span {
  readonly start: number;
  readonly end: number;
}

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

const closed = (
  chars: readonly string[],
  span: Span,
  index: number,
): Scan & { readonly found: Option.Option<number> } => ({
  ...opened(chars[index] ?? "", index),
  found: placeholder(chars, span, index),
});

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
