import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Escape character in actionlint's expected output and in regular expressions.
 * @hime5 fu4.test.actionlint-expected.backslash
 */
const BACKSLASH = "\\";

/**
 * Ending of an expected line whose message is a regular expression that closes with an escaped kind
 * bracket.
 * @hime5 fu4.test.actionlint-expected.closing-regex
 */
const CLOSING_REGEX = `${BACKSLASH}]/`;

/**
 * Delimiter that marks an expected line as a regular expression.
 * @hime5 fu4.test.actionlint-expected.slash
 */
const SLASH = "/";

/**
 * Offset where a slice of an expected line begins.
 * @hime5 fu4.test.actionlint-expected.start
 */
const START = 0;

/**
 * Step of one character, to skip a delimiter or look at a neighbor.
 * @hime5 fu4.test.actionlint-expected.next
 */
const NEXT = 1;

/**
 * Character after an opening brace that makes it a repetition count rather than a literal brace.
 * @hime5 fu4.test.actionlint-expected.digit
 */
const DIGIT = /\d/u;

/**
 * Character before a closing brace that makes it end a repetition count.
 * @hime5 fu4.test.actionlint-expected.repeat-end
 */
const REPEAT_END = /[\d,]/u;

/**
 * Escapes left at the end of a kind taken from an escaped bracket.
 * @hime5 fu4.test.actionlint-expected.trailing-backslashes
 */
const TRAILING_BACKSLASHES = /\\+$/u;

/**
 * Regular expression flags to try, unicode first and then none for Go patterns that unicode mode
 * rejects.
 * @hime5 fu4.test.actionlint-expected.flags
 */
const FLAGS = ["u", ""];

/** Kind of a pattern line without brackets, telling runner label checks from expression checks. */
const labelled = (line: string): string => {
  if (Str.includes(' label "')(line)) {
    return "runner-label";
  }
  return "expression";
};

/** Rule kind written in the last bracket of an expected message. */
const bracketed = (body: string): Option.Option<string> =>
  pipe(
    Str.lastIndexOf("[")(body),
    Option.map((open) => Str.replace(TRAILING_BACKSLASHES, "")(Str.slice(open + NEXT)(body))),
    Option.filter(Str.isNonEmpty),
  );

/** Reads which actionlint rule an expected output line belongs to, if any. */
export const kindOf = (line: string): Option.Option<string> => {
  if (Str.endsWith(CLOSING_REGEX)(line)) {
    return bracketed(Str.slice(START, -CLOSING_REGEX.length)(line));
  }
  if (Str.startsWith(SLASH)(line)) {
    return Option.some(labelled(line));
  }
  if (Str.endsWith("]")(line)) {
    return bracketed(Str.slice(START, -NEXT)(line));
  }
  return Option.none();
};

/**
 * Tells whether an expected kind, possibly a group of alternatives, names a rule already ported.
 */
export const isPorted =
  (ported: readonly string[]) =>
  (kind: string): boolean =>
    pipe(
      Str.replaceAll(/^\(|\)$/gu, "")(kind),
      Str.split("|"),
      Arr.some((each) => Arr.contains(ported, each)),
    );

/** Tells whether a brace is part of a repetition count in a regular expression. */
const isRepetition = (char: string, previous: string, next: string): boolean =>
  (char === "{" && DIGIT.test(next)) || (char === "}" && REPEAT_END.test(previous));

/** Escapes a brace that Go reads literally but JavaScript would reject. */
const escapeAt =
  (chars: readonly string[]) =>
  (char: string, index: number): string => {
    const previous = pipe(
      Arr.get(chars, index - NEXT),
      Option.getOrElse(() => ""),
    );
    const next = pipe(
      Arr.get(chars, index + NEXT),
      Option.getOrElse(() => ""),
    );
    const brace = char === "{" || char === "}";
    if (brace && previous !== BACKSLASH && !isRepetition(char, previous, next)) {
      return `${BACKSLASH}${char}`;
    }
    return char;
  };

/** Rewrites a Go regular expression so its literal braces compile in JavaScript. */
const goLiteralBraces = (source: string): string => {
  const chars = Str.split("")(source);
  return pipe(chars, Arr.map(escapeAt(chars)), Arr.join(""));
};

/** Compiles a pattern with given flags, or nothing when it is invalid. */
const attempt =
  (source: string) =>
  (flags: string): Option.Option<RegExp> => {
    try {
      return Option.some(new RegExp(source, flags));
    } catch {
      return Option.none();
    }
  };

/** Compiles a Go regular expression from actionlint's tests into a JavaScript one. */
const compile = (source: string): Option.Option<RegExp> =>
  pipe(
    [source, goLiteralBraces(source)],
    Arr.flatMap((candidate) => pipe(FLAGS, Arr.map(attempt(candidate)))),
    Arr.getSomes,
    Arr.head,
  );

/** Tells whether an expected message is a slash-delimited regular expression. */
const isPattern = (want: string): boolean =>
  want.length > NEXT && Str.startsWith(SLASH)(want) && Str.endsWith(SLASH)(want);

/** Tells whether an actual message satisfies an expected one, literally or by pattern. */
export const matches =
  (have: string) =>
  (want: string): boolean => {
    if (isPattern(want)) {
      return pipe(
        compile(Str.slice(NEXT, -NEXT)(want)),
        Option.exists((pattern) => pattern.test(have)),
      );
    }
    return want === have;
  };

/** Tells whether actual output lines match the expected ones one for one. */
export const sameLines =
  (have: readonly string[]) =>
  (want: readonly string[]): boolean =>
    want.length === have.length &&
    pipe(
      Arr.zip(want, have),
      Arr.every(([expected, actual]) => matches(actual)(expected)),
    );
