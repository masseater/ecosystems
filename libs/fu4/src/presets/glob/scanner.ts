import { Option } from "effect";

import { codePoints, quote, quoteChar } from "#/presets/text/index.ts";

export interface InvalidGlob {
  readonly message: string;
  readonly column: number;
}

export interface Glob {
  readonly isRef: boolean;
  readonly peek: () => Option.Option<string>;
  readonly next: () => Option.Option<string>;
  readonly fail: (message: string) => void;
  readonly prec: () => boolean;
  readonly setPrec: (value: boolean) => void;
  readonly errors: () => readonly InvalidGlob[];
}

/** @hime5 fu4.glob-scanner.first-line Number of the first line of a pattern, as reported positions count from one. */
const FIRST_LINE = 1;

/** @hime5 fu4.glob-scanner.start Index and column where scanning begins. */
const START = 0;

/** @hime5 fu4.glob-scanner.next Step the cursor moves for each consumed character. */
const NEXT = 1;

/** @hime5 fu4.glob-scanner.newline Line feed, which moves the cursor to a new line. */
const NEWLINE = "\n";

/** @hime5 fu4.glob-scanner.nul Null character, which a pattern may never contain. */
const NUL = "\0";

/** @hime5 fu4.glob-scanner.replacement Character shown in messages when the input ended where a character was expected. */
const REPLACEMENT = "�";

/** @hime5 fu4.glob-scanner.printed-length Length of a quoted single printable character, used to tell printable characters from escaped ones. */
const PRINTED_LENGTH = 3;

export const isPrint = (char: string): boolean =>
  char === "\\" || char === "'" || codePoints(quoteChar(char)).length === PRINTED_LENGTH;

export const describeChar = (char: Option.Option<string>): string =>
  char.pipe(
    Option.getOrElse(() => REPLACEMENT),
    quoteChar,
  );

interface Place {
  readonly at: number;
  readonly line: number;
  readonly column: number;
}

export interface GlobInput {
  readonly pattern: string;
  readonly isRef: boolean;
}

/** @hime5 fu4.glob-scanner.origin Cursor position before the first character. */
const ORIGIN: Place = { at: START, line: FIRST_LINE, column: START };

const after = (place: Place, char: string): Place => {
  if (char === NEWLINE) {
    return { at: place.at + NEXT, line: place.line + NEXT, column: START };
  }
  return { ...place, at: place.at + NEXT, column: place.column + NEXT };
};

const columnOf = (place: Place): number => {
  if (place.line > FIRST_LINE) {
    return START;
  }
  return place.column;
};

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
