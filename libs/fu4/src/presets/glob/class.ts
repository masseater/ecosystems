import { Option, String as Str, pipe } from "effect";

import { quoteChar } from "#/presets/text/index.ts";

import { unexpected } from "./messages.ts";
import type { Glob } from "./scanner.ts";

/**
 * Weight of a lone character inside a bracket class, used to spot a class holding just one
 * character.
 * @hime5 fu4.glob-class.single-weight
 */
const SINGLE = 1;

/**
 * Weight a from-to range adds to the members counted inside a bracket class.
 * @hime5 fu4.glob-class.range-weight
 */
const RANGE = 2;

/**
 * Starting point for counting members and the position of the code point read from a character.
 * @hime5 fu4.glob-class.first-index
 */
const FIRST = 0;

/**
 * Place named in errors about a malformed from-to range inside a bracket class.
 * @hime5 fu4.glob-class.range-place
 */
const RANGE_PLACE = "character range in []";

/**
 * Outcome of reading a bracket class: none when the pattern ended before the closing bracket,
 * otherwise the last character read.
 */
export type ClassEnd = Option.Option<Option.Option<string>>;

/** Tells whether an optional character is present and equals the expected one. */
const is = (char: Option.Option<string>, expected: string): boolean =>
  Option.exists(char, (found) => found === expected);

/** Unicode code point of a character, so range bounds can be compared numerically. */
const codeOf = (char: string): number =>
  Option.getOrElse(Str.codePointAt(FIRST)(char), () => FIRST);

/** Reports a range whose start comes after its end, passing the end character through. */
const reversed = (glob: Glob, start: string, end: Option.Option<string>): Option.Option<string> => {
  const larger = pipe(
    end,
    Option.filter((each) => codeOf(start) > codeOf(each)),
  );
  for (const found of Option.toArray(larger)) {
    unexpected(glob)(
      end,
      RANGE_PLACE,
      `start of range ${quoteChar(start)} (${String(codeOf(start))}) is larger than end of range ${quoteChar(found)} (${String(codeOf(found))})`,
    );
  }
  return end;
};

/**
 * Reads the character after a dash in a bracket class and reports a missing or reversed range end.
 */
const rangeEnd = (glob: Glob, start: string): Option.Option<string> => {
  glob.next();
  if (is(glob.peek(), "]")) {
    const char = glob.next();
    unexpected(glob)(char, RANGE_PLACE, "end of range is missing");
    return char;
  }
  if (Option.isNone(glob.peek())) {
    return Option.none();
  }
  return reversed(glob, start, glob.next());
};

/**
 * One step through a bracket class: the character reached, how much it adds to the member count,
 * and whether the class closed.
 */
interface Member {
  readonly last: Option.Option<string>;
  readonly count: number;
  readonly done: boolean;
}

/** Reads the next single character or range of a bracket class, reporting a class left unclosed. */
const member = (glob: Glob): Option.Option<Member> => {
  const char = glob.next();
  if (Option.isNone(char)) {
    unexpected(glob)(Option.none(), "end of character match []", "missing ]");
    return Option.none();
  }
  if (char.value === "]") {
    return Option.some({ last: char, count: FIRST, done: true });
  }
  if (!is(glob.peek(), "-")) {
    return Option.some({ last: char, count: SINGLE, done: false });
  }
  const last = rangeEnd(glob, char.value);
  return Option.some({ last, count: RANGE, done: is(last, "]") });
};

/** Reads a bracket class up to its closing bracket and warns when it holds only one character. */
const members = (glob: Glob): ClassEnd => {
  let count = FIRST;
  for (;;) {
    const found = member(glob);
    if (Option.isNone(found)) {
      return Option.none();
    }
    count += found.value.count;
    if (found.value.done) {
      if (count === SINGLE) {
        unexpected(glob)(
          found.value.last,
          "character match []",
          "character match with single character is useless. simply use x instead of [x]",
        );
      }
      return Option.some(found.value.last);
    }
  }
};

/**
 * Checks a bracket character class in a branch or tag filter, rejecting empty, unclosed,
 * single-character and reversed-range classes the way GitHub does.
 */
export const validateClass = (glob: Glob): ClassEnd => {
  if (is(glob.peek(), "]")) {
    const char = glob.next();
    unexpected(glob)(char, "content of character match []", "character match must not be empty");
    return Option.some(char);
  }
  return members(glob);
};
