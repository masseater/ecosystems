import { Option } from "effect";

import { codePoints, quote, quoteChar } from "#/presets/text/index.ts";

/** @hime5 fu4.glob-scanner.invalid-glob */
export interface InvalidGlob {
  readonly message: string;
  readonly column: number;
}

/** @hime5 fu4.glob-scanner.glob */
export interface Glob {
  readonly isRef: boolean;
  readonly peek: () => Option.Option<string>;
  readonly next: () => Option.Option<string>;
  readonly fail: (message: string) => void;
  readonly prec: () => boolean;
  readonly setPrec: (value: boolean) => void;
  readonly errors: () => readonly InvalidGlob[];
}

/** @hime5 fu4.glob-scanner.first-line */
const FIRST_LINE = 1;

/** @hime5 fu4.glob-scanner.start */
const START = 0;

/** @hime5 fu4.glob-scanner.next */
const NEXT = 1;

/** @hime5 fu4.glob-scanner.newline */
const NEWLINE = "\n";

/** @hime5 fu4.glob-scanner.nul */
const NUL = "\0";

/** @hime5 fu4.glob-scanner.replacement */
const REPLACEMENT = "�";

/** @hime5 fu4.glob-scanner.printed-length */
const PRINTED_LENGTH = 3;

export const isPrint = (char: string): boolean =>
  char === "\\" || char === "'" || codePoints(quoteChar(char)).length === PRINTED_LENGTH;

export const describeChar = (char: Option.Option<string>): string =>
  char.pipe(
    Option.getOrElse(() => REPLACEMENT),
    quoteChar,
  );

/** @hime5 fu4.glob-scanner.place */
interface Place {
  readonly at: number;
  readonly line: number;
  readonly column: number;
}

/** @hime5 fu4.glob-scanner.glob-input */
export interface GlobInput {
  readonly pattern: string;
  readonly isRef: boolean;
}

/** @hime5 fu4.glob-scanner.origin */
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
