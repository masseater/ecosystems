import { Option, pipe } from "effect";

import { codePoints } from "#/presets/text/index.ts";

/**
 * Outcome of a bracket expression: whether the character fell in it and where the pattern
 * continues.
 */
interface ClassMatch {
  readonly matched: boolean;
  readonly used: number;
}

/** One character range inside a bracket expression and where it ends in the pattern. */
interface Bounds {
  readonly low: string;
  readonly high: string;
  readonly end: number;
}

/** Matching position: the pattern and path as code points and how far each has been consumed. */
interface Cursor {
  readonly pattern: readonly string[];
  readonly name: readonly string[];
  readonly from: number;
  readonly at: number;
}

/** Continues matching from a cursor and tells whether the rest matches. */
type Recurse = (cursor: Cursor) => boolean;

/**
 * Step over one code point in the pattern or the path.
 * @hime5 fu4.match.next
 */
const NEXT = 1;

/**
 * Step over an escape and the character it escapes.
 * @hime5 fu4.match.second
 */
const SECOND = 2;

/**
 * Position where matching begins in both the pattern and the path.
 * @hime5 fu4.match.start
 */
const START = 0;

/** Reads the code point at a position, if there is one. */
const at = (chars: readonly string[], index: number): Option.Option<string> =>
  Option.fromNullishOr(chars[index]);

/** Reads one character of a bracket expression, resolving a backslash escape. */
const literalAt = (
  pattern: readonly string[],
  index: number,
): Option.Option<readonly [string, number]> =>
  Option.flatMap(at(pattern, index), (char) => {
    if (char === "\\") {
      return Option.map(at(pattern, index + NEXT), (escaped) => [escaped, index + SECOND] as const);
    }
    return Option.some([char, index + NEXT] as const);
  });

/** Reads the upper end of a range like a-z, or reuses the lower end when there is no range. */
const rangeAt = (
  pattern: readonly string[],
  low: string,
  index: number,
): Option.Option<readonly [string, number]> => {
  const isRange =
    Option.exists(at(pattern, index), (char) => char === "-") &&
    Option.exists(at(pattern, index + NEXT), (char) => char !== "]");
  if (!isRange) {
    return Option.some([low, index] as const);
  }
  return literalAt(pattern, index + NEXT);
};

/** Reads one range or single character of a bracket expression. */
const boundsAt = (pattern: readonly string[], index: number): Option.Option<Bounds> =>
  pipe(
    literalAt(pattern, index),
    Option.flatMap(([low, after]) =>
      Option.map(rangeAt(pattern, low, after), ([high, end]): Bounds => ({ low, high, end })),
    ),
  );

/**
 * Scans a bracket expression to its closing bracket, testing whether a character falls in any
 * range.
 */
const scanClass = (
  pattern: readonly string[],
  char: string,
  start: number,
): Option.Option<ClassMatch> => {
  let index = start;
  let matched = false;
  for (let first = true; ; first = false) {
    if (Option.exists(at(pattern, index), (current) => current === "]") && !first) {
      return Option.some({ matched, used: index + NEXT });
    }
    const bounds = boundsAt(pattern, index);
    if (Option.isNone(bounds)) {
      return Option.none();
    }
    matched ||= bounds.value.low <= char && char <= bounds.value.high;
    index = bounds.value.end;
  }
};

/** Tests a character against a bracket expression, honoring a leading caret that negates it. */
const classMatches = (pattern: readonly string[], char: string): Option.Option<ClassMatch> => {
  const negated = Option.exists(at(pattern, START), (first) => first === "^");
  return Option.map(scanClass(pattern, char, Number(negated)), (found) => ({
    ...found,
    matched: found.matched !== negated,
  }));
};

/** Moves a cursor forward in the pattern and the path. */
const advanced = (cursor: Cursor, pattern: number, name: number): Cursor => ({
  ...cursor,
  from: cursor.from + pattern,
  at: cursor.at + name,
});

/** Matches an asterisk against any run of characters that stays within one path segment. */
const star = (recurse: Recurse, cursor: Cursor): boolean => {
  for (let skip = cursor.at; skip <= cursor.name.length; skip += NEXT) {
    if (recurse({ ...cursor, from: cursor.from + NEXT, at: skip })) {
      return true;
    }
    if (cursor.name[skip] === "/") {
      return false;
    }
  }
  return false;
};

/** Matches a non-slash character against a bracket expression and continues after it. */
const bracket = (recurse: Recurse, cursor: Cursor, char: string): boolean =>
  char !== "/" &&
  Option.exists(
    classMatches(cursor.pattern.slice(cursor.from + NEXT), char),
    (found) => found.matched && recurse(advanced(cursor, NEXT + found.used, NEXT)),
  );

/** Matches a backslash-escaped pattern character literally. */
const escapedMatch = (recurse: Recurse, cursor: Cursor, char: string): boolean =>
  Option.exists(at(cursor.pattern, cursor.from + NEXT), (escaped) => escaped === char) &&
  recurse(advanced(cursor, SECOND, NEXT));

/** Matches one pattern character, question mark, bracket or escape against one path character. */
const single = (
  recurse: Recurse,
  cursor: Cursor,
  { head, char }: { readonly head: string; readonly char: string },
): boolean => {
  if (head === "?") {
    return char !== "/" && recurse(advanced(cursor, NEXT, NEXT));
  }
  if (head === "[") {
    return bracket(recurse, cursor, char);
  }
  if (head === "\\") {
    return escapedMatch(recurse, cursor, char);
  }
  return head === char && recurse(advanced(cursor, NEXT, NEXT));
};

/** Matches the rest of a glob against the rest of a path from a cursor. */
const matchFrom: Recurse = (cursor) =>
  Option.match(at(cursor.pattern, cursor.from), {
    onNone: () => cursor.at === cursor.name.length,
    onSome: (head) => {
      if (head === "*") {
        return star(matchFrom, cursor);
      }
      return Option.exists(at(cursor.name, cursor.at), (char) =>
        single(matchFrom, cursor, { head, char }),
      );
    },
  });

/** Tests whether a path fits a glob where wildcards never cross a slash. */
export const pathMatch =
  (pattern: string) =>
  (name: string): boolean =>
    matchFrom({ pattern: codePoints(pattern), name: codePoints(name), from: START, at: START });
