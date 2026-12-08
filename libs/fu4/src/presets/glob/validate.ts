import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { validateClass } from "./class.ts";
import { invalidRefChar, unexpected } from "./messages.ts";
import { globOf } from "./scanner.ts";
import type { Glob, InvalidGlob } from "./scanner.ts";

/**
 * Explanation attached to a ref pattern error when a character git forbids in branch and tag names
 * appears.
 * @hime5 fu4.glob-validate.range-reason
 */
const RANGE_REASON = "ref name cannot contain spaces, ~, ^, :, [, ?, *";

/**
 * Explanation given when a repetition operator such as ? or + follows another special character
 * instead of a literal.
 * @hime5 fu4.glob-validate.special-reason
 */
const SPECIAL_REASON = "the preceding character must not be special character";

/**
 * Explanation given when a line break appears inside a filter pattern, where GitHub Actions does
 * not allow one.
 * @hime5 fu4.glob-validate.newline-reason
 */
const NEWLINE_REASON = "newline cannot be contained";

/**
 * Characters git refuses in ref names, reported when they appear unescaped in a branch or tag
 * filter.
 * @hime5 fu4.glob-validate.ref-invalid
 */
const REF_INVALID: readonly string[] = [" ", "\t", "~", "^", ":"];

/**
 * Wildcard characters that a backslash turns into literals but that still cannot appear in a ref
 * name.
 * @hime5 fu4.glob-validate.escapable
 */
const ESCAPABLE: readonly string[] = ["[", "?", "*"];

/**
 * Characters a backslash escapes to themselves without any further check.
 * @hime5 fu4.glob-validate.self-escaped
 */
const SELF_ESCAPED: readonly string[] = ["+", "\\", "!"];

/**
 * Final characters git forbids at the end of a ref name, checked when a branch or tag filter ends.
 * @hime5 fu4.glob-validate.endings
 */
const ENDINGS: readonly string[] = ["/", "."];

/**
 * Messages for path filters that have surrounding whitespace or are only a relative directory
 * reference.
 * @hime5 fu4.glob-validate.path-errors
 */
const PATH_ERRORS = {
  spaces: "leading and trailing spaces are not allowed in glob path",
  relative: "'.' and '..' are not allowed in glob path",
};

/**
 * Column reported for path filter errors that concern the whole pattern rather than one character.
 * @hime5 fu4.glob-validate.start
 */
const START = 0;

/** Tells whether the scanned character is present and equals the expected one. */
const is = (char: Option.Option<string>, expected: string): boolean =>
  Option.exists(char, (found) => found === expected);

/** Tells whether the scanned character is present and belongs to the given character set. */
const within = (char: Option.Option<string>, set: readonly string[]): boolean =>
  Option.exists(char, (found) => Arr.contains(set, found));

/**
 * Consumes a backslash-escaped wildcard and, in a ref filter, reports it because git forbids that
 * character in ref names.
 */
const escapedSpecial = (glob: Glob): Option.Option<string> => {
  const char = glob.next();
  if (glob.isRef) {
    invalidRefChar(glob)(glob.peek(), RANGE_REASON);
  }
  return char;
};

/**
 * Handles the character after a backslash, accepting valid escapes and reporting escapes a ref
 * filter does not allow.
 */
const escaped = (glob: Glob, backslash: Option.Option<string>): Option.Option<string> => {
  if (within(glob.peek(), ESCAPABLE)) {
    return escapedSpecial(glob);
  }
  if (within(glob.peek(), SELF_ESCAPED)) {
    return glob.next();
  }
  if (!glob.isRef) {
    return backslash;
  }
  invalidRefChar(glob)(
    backslash,
    "only special characters [, ?, +, *, \\, ! can be escaped with \\",
  );
  return glob.next();
};

/**
 * Builds the handler for ? and +, which report an error unless a literal character precedes them.
 */
const repeating =
  (char: string, what: string) =>
  (glob: Glob): Option.Option<Option.Option<string>> => {
    if (!glob.prec()) {
      unexpected(glob)(Option.some(char), what, SPECIAL_REASON);
    }
    return Option.some(Option.some(char));
  };

/** Handles a carriage return, consuming a following line feed and reporting the line break. */
const carriage = (glob: Glob, char: Option.Option<string>): Option.Option<string> => {
  const last = pipe(
    glob.peek(),
    Option.filter((found) => found === "\n"),
    Option.match({ onNone: () => char, onSome: () => glob.next() }),
  );
  unexpected(glob)(last, "", NEWLINE_REASON);
  return last;
};

/**
 * Per-character checks for the special characters of the GitHub Actions filter pattern syntax.
 * @hime5 fu4.glob-validate.handlers
 */
const HANDLERS: Readonly<
  Record<string, (glob: Glob, char: Option.Option<string>) => Option.Option<Option.Option<string>>>
> = {
  "\\": (glob, char) => Option.some(escaped(glob, char)),
  "?": repeating("?", "special character ? (zero or one)"),
  "+": repeating("+", "special character + (one or more)"),
  "*": (_glob, char) => Option.some(char),
  "[": (glob) => validateClass(glob),
  "\r": (glob, char) => Option.some(carriage(glob, char)),
  "\n": (glob, char) => {
    unexpected(glob)(char, "", NEWLINE_REASON);
    return Option.some(char);
  },
};

/**
 * Operators after which a repetition operator is not allowed, because they do not count as a
 * preceding literal.
 * @hime5 fu4.glob-validate.non-preceding
 */
const NON_PRECEDING: readonly string[] = ["?", "+", "*"];

/**
 * Checks one scanned character with its special handler or the ref name rules, returning the last
 * consumed character.
 */
const step = (glob: Glob, char: Option.Option<string>): Option.Option<Option.Option<string>> => {
  const handler = pipe(
    char,
    Option.flatMap((found) => Rec.get(HANDLERS, found)),
  );
  if (Option.isSome(handler)) {
    return handler.value(glob, char);
  }
  if (glob.isRef && within(char, REF_INVALID)) {
    invalidRefChar(glob)(char, RANGE_REASON);
  }
  return Option.some(char);
};

/**
 * Advances the scan by one character and says whether more input remains, checking ref endings at
 * the end.
 */
const validateNext = (glob: Glob): boolean => {
  const char = glob.next();
  const last = step(glob, char);
  if (Option.isNone(last)) {
    return false;
  }
  glob.setPrec(!within(char, NON_PRECEDING));
  if (Option.isSome(glob.peek())) {
    return true;
  }
  if (glob.isRef && within(last.value, ENDINGS)) {
    invalidRefChar(glob)(last.value, "ref name must not end with / and .");
  }
  return false;
};

/** Consumes a leading ! negation and reports it when nothing follows. */
const negated = (glob: Glob): boolean => {
  glob.next();
  if (Option.isNone(glob.peek())) {
    unexpected(glob)(
      Option.some("!"),
      "! at first character (negate pattern)",
      "at least one character must follow !",
    );
    return false;
  }
  glob.setPrec(false);
  return true;
};

/**
 * Checks the first character of a pattern, where a ref filter may not start with / and a ! marks
 * negation.
 */
const validateStart = (glob: Glob): boolean => {
  if (glob.isRef && is(glob.peek(), "/")) {
    glob.next();
    invalidRefChar(glob)(Option.some("/"), "ref name must not start with /");
    glob.setPrec(true);
    return true;
  }
  if (!is(glob.peek(), "!")) {
    return true;
  }
  return negated(glob);
};

/** Scans a whole filter pattern and collects every syntax error found in it. */
const validate = (pattern: string, isRef: boolean): readonly InvalidGlob[] => {
  const glob = globOf({ pattern, isRef });
  if (Str.isEmpty(pattern)) {
    glob.fail("glob pattern cannot be empty");
    return glob.errors();
  }
  let more = validateStart(glob);
  while (more) {
    more = validateNext(glob);
  }
  return glob.errors();
};

/**
 * Directory references that a path filter may not consist of.
 * @hime5 fu4.glob-validate.relative
 */
const RELATIVE: readonly string[] = [".", ".."];

/**
 * Tells whether a path filter names the current or parent directory, which GitHub Actions rejects.
 */
const isRelative = (body: string): boolean =>
  Arr.contains(RELATIVE, body) || Str.startsWith("./")(body) || Str.startsWith("../")(body);

/**
 * Checks a branch or tag filter of a workflow trigger against the glob syntax and git ref name
 * rules.
 */
export const validateRef = (pattern: string): readonly InvalidGlob[] => validate(pattern, true);

/**
 * Checks a paths filter of a workflow trigger for surrounding whitespace, relative references and
 * glob syntax errors.
 */
export const validatePath = (pattern: string): readonly InvalidGlob[] => {
  const trimmed = Str.trim(pattern);
  const errors: InvalidGlob[] = [];
  if (trimmed !== pattern) {
    errors.push({ message: PATH_ERRORS.spaces, column: START });
  }
  if (isRelative(Str.replace(/^!/u, "")(trimmed))) {
    errors.push({ message: PATH_ERRORS.relative, column: START });
  }
  if (errors.length > START) {
    return errors;
  }
  return validate(pattern, false);
};
