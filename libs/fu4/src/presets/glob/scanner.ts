import { Option } from "effect";

import { codePoints, quote, quoteChar } from "#/presets/text/index.ts";

/** A syntax error in a workflow filter pattern and the column where it was found. */
export interface InvalidGlob {
  readonly message: string;
  readonly column: number;
}

/**
 * Cursor over a filter pattern that records errors and whether a literal precedes the current
 * position.
 */
export interface Glob {
  readonly isRef: boolean;
  readonly peek: () => Option.Option<string>;
  readonly next: () => Option.Option<string>;
  readonly fail: (message: string) => void;
  readonly prec: () => boolean;
  readonly setPrec: (value: boolean) => void;
  readonly errors: () => readonly InvalidGlob[];
}

/**
 * Number of the first line of a pattern, as reported positions count from one.
 * @hime5 fu4.glob-scanner.first-line
 */
const FIRST_LINE = 1;

/**
 * Index and column where scanning begins.
 * @hime5 fu4.glob-scanner.start
 */
const START = 0;

/**
 * Step the cursor moves for each consumed character.
 * @hime5 fu4.glob-scanner.next
 */
const NEXT = 1;

/**
 * Line feed, which moves the cursor to a new line.
 * @hime5 fu4.glob-scanner.newline
 */
const NEWLINE = "\n";

/**
 * Null character, which a pattern may never contain.
 * @hime5 fu4.glob-scanner.nul
 */
const NUL = "\0";

/**
 * Character shown in messages when the input ended where a character was expected.
 * @hime5 fu4.glob-scanner.replacement
 */
const REPLACEMENT = "�";

/**
 * Length of a quoted single printable character, used to tell printable characters from escaped
 * ones.
 * @hime5 fu4.glob-scanner.printed-length
 */
const PRINTED_LENGTH = 3;

/** Tells whether a character prints as itself when quoted rather than as an escape sequence. */
export const isPrint = (char: string): boolean =>
  char === "\\" || char === "'" || codePoints(quoteChar(char)).length === PRINTED_LENGTH;

/** Quotes a scanned character for messages, showing the replacement mark at the end of input. */
export const describeChar = (char: Option.Option<string>): string =>
  char.pipe(
    Option.getOrElse(() => REPLACEMENT),
    quoteChar,
  );

/** Position of the cursor as an index, line and column. */
interface Place {
  readonly at: number;
  readonly line: number;
  readonly column: number;
}

/** Pattern to scan and whether it filters git refs, which adds ref name rules. */
export interface GlobInput {
  readonly pattern: string;
  readonly isRef: boolean;
}

/**
 * Cursor position before the first character.
 * @hime5 fu4.glob-scanner.origin
 */
const ORIGIN: Place = { at: START, line: FIRST_LINE, column: START };

/** Moves a position past one character, starting a new line after a line feed. */
const after = (place: Place, char: string): Place => {
  if (char === NEWLINE) {
    return { at: place.at + NEXT, line: place.line + NEXT, column: START };
  }
  return { ...place, at: place.at + NEXT, column: place.column + NEXT };
};

/** Column to report for an error, which is zero once the scan has passed a line break. */
const columnOf = (place: Place): number => {
  if (place.line > FIRST_LINE) {
    return START;
  }
  return place.column;
};

/** Creates a cursor over a pattern that also reports NUL characters as it scans. */
export const globOf = ({ pattern, isRef }: GlobInput): Glob => {
  const chars = codePoints(pattern);
  const errors: InvalidGlob[] = [];
  let place = ORIGIN;
  let prec = false;
  const fail = (message: string): void => {
    errors.push({ message, column: columnOf(place) });
  };
  const peek = (): Option.Option<string> => Option.fromNullishOr(chars[place.at]);
  return {
    isRef,
    peek,
    next: (): Option.Option<string> => {
      const char = peek();
      for (const found of Option.toArray(char)) {
        place = after(place, found);
        if (found === NUL) {
          fail(`error while scanning glob pattern ${quote(pattern)}: invalid character NUL`);
        }
      }
      return char;
    },
    fail,
    prec: () => prec,
    setPrec: (value): void => {
      prec = value;
    },
    errors: () => errors,
  };
};
