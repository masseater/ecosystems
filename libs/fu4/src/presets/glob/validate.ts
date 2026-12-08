import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { validateClass } from "./class.ts";
import { invalidRefChar, unexpected } from "./messages.ts";
import { globOf } from "./scanner.ts";
import type { Glob, InvalidGlob } from "./scanner.ts";

/** @hime5 fu4.glob-validate.range-reason Explanation attached to a ref pattern error when a character git forbids in branch and tag names appears. */
const RANGE_REASON = "ref name cannot contain spaces, ~, ^, :, [, ?, *";

/** @hime5 fu4.glob-validate.special-reason Explanation given when a repetition operator such as ? or + follows another special character instead of a literal. */
const SPECIAL_REASON = "the preceding character must not be special character";

/** @hime5 fu4.glob-validate.newline-reason Explanation given when a line break appears inside a filter pattern, where GitHub Actions does not allow one. */
const NEWLINE_REASON = "newline cannot be contained";

/** @hime5 fu4.glob-validate.ref-invalid Characters git refuses in ref names, reported when they appear unescaped in a branch or tag filter. */
const REF_INVALID: readonly string[] = [" ", "\t", "~", "^", ":"];

/** @hime5 fu4.glob-validate.escapable Wildcard characters that a backslash turns into literals but that still cannot appear in a ref name. */
const ESCAPABLE: readonly string[] = ["[", "?", "*"];

/** @hime5 fu4.glob-validate.self-escaped Characters a backslash escapes to themselves without any further check. */
const SELF_ESCAPED: readonly string[] = ["+", "\\", "!"];

/** @hime5 fu4.glob-validate.endings Final characters git forbids at the end of a ref name, checked when a branch or tag filter ends. */
const ENDINGS: readonly string[] = ["/", "."];

/** @hime5 fu4.glob-validate.path-errors Messages for path filters that have surrounding whitespace or are only a relative directory reference. */
const PATH_ERRORS = {
  spaces: "leading and trailing spaces are not allowed in glob path",
  relative: "'.' and '..' are not allowed in glob path",
};

/** @hime5 fu4.glob-validate.start Column reported for path filter errors that concern the whole pattern rather than one character. */
const START = 0;

const is = (char: Option.Option<string>, expected: string): boolean =>
  Option.exists(char, (found) => found === expected);

const within = (char: Option.Option<string>, set: readonly string[]): boolean =>
  Option.exists(char, (found) => Arr.contains(set, found));

const escapedSpecial = (glob: Glob): Option.Option<string> => {
  const char = glob.next();
  if (glob.isRef) {
    invalidRefChar(glob)(glob.peek(), RANGE_REASON);
  }
  return char;
};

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

const repeating =
  (char: string, what: string) =>
  (glob: Glob): Option.Option<Option.Option<string>> => {
    if (!glob.prec()) {
      unexpected(glob)(Option.some(char), what, SPECIAL_REASON);
    }
    return Option.some(Option.some(char));
  };

const carriage = (glob: Glob, char: Option.Option<string>): Option.Option<string> => {
  const last = pipe(
    glob.peek(),
    Option.filter((found) => found === "\n"),
    Option.match({ onNone: () => char, onSome: () => glob.next() }),
  );
  unexpected(glob)(last, "", NEWLINE_REASON);
  return last;
};

/** @hime5 fu4.glob-validate.handlers Per-character checks for the special characters of the GitHub Actions filter pattern syntax. */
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

/** @hime5 fu4.glob-validate.non-preceding Operators after which a repetition operator is not allowed, because they do not count as a preceding literal. */
const NON_PRECEDING: readonly string[] = ["?", "+", "*"];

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

/** @hime5 fu4.glob-validate.relative Directory references that a path filter may not consist of. */
const RELATIVE: readonly string[] = [".", ".."];

const isRelative = (body: string): boolean =>
  Arr.contains(RELATIVE, body) || Str.startsWith("./")(body) || Str.startsWith("../")(body);

export const validateRef = (pattern: string): readonly InvalidGlob[] => validate(pattern, true);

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
