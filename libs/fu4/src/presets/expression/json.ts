import { Option, String as Str, pipe } from "effect";

import { quoteChar } from "#/presets/text/index.ts";

/**
 * Byte offset and message of the first syntax error in a JSON string, worded like Go's
 * encoding/json.
 */
export interface JsonError {
  readonly offset: number;
  readonly message: string;
}

/** Cursor over the bytes of a JSON text that can look at, skip and report its position. */
interface Scanner {
  readonly peek: () => Option.Option<string>;
  readonly skip: () => void;
  readonly position: () => number;
  readonly size: number;
}

/** Outcome of parsing one piece of JSON: nothing on success or the error found. */
type Step = Option.Option<JsonError>;

/**
 * Successful parsing outcome, carrying no error.
 * @hime5 fu4.json.ok
 */
const OK: Step = Option.none();

/**
 * Step from one byte to the following one while scanning JSON.
 * @hime5 fu4.json.next
 */
const NEXT = 1;

/**
 * Position the JSON scanner starts at, and the code point index read from a character.
 * @hime5 fu4.json.first
 */
const FIRST = 0;

/**
 * Number of hexadecimal digits a \u escape in a JSON string must have.
 * @hime5 fu4.json.hex-digits
 */
const HEX_DIGITS = 4;

/**
 * First code point above the control characters that a JSON string may not hold raw.
 * @hime5 fu4.json.control-end
 */
const CONTROL_END = 0x20;

/**
 * Whitespace characters JSON allows between tokens.
 * @hime5 fu4.json.spaces
 */
const SPACES = new Set([" ", "\t", "\r", "\n"]);

/**
 * Characters that may follow a backslash in a JSON string besides u.
 * @hime5 fu4.json.escapes
 */
const ESCAPES = new Set(["b", "f", "n", "r", "t", "\\", "/", '"']);

/**
 * Matches one decimal digit of a JSON number.
 * @hime5 fu4.json.digit
 */
const DIGIT = /^\d$/u;

/**
 * Matches one hexadecimal digit of a \u escape.
 * @hime5 fu4.json.hex
 */
const HEX = /^[\dA-Fa-f]$/u;

/**
 * Matches a character that can begin a JSON number: a minus sign or a digit.
 * @hime5 fu4.json.number-start
 */
const NUMBER_START = /^[-\d]$/u;

/**
 * Matches a digit that may lead the integer part of a JSON number without being a lone zero.
 * @hime5 fu4.json.nonzero
 */
const NONZERO = /^[1-9]$/u;

/** Tells whether the scanner is on a given character. */
const at = (scan: Scanner, char: string): boolean =>
  Option.exists(scan.peek(), (found) => found === char);

/** Tells whether the scanner is on a character that a pattern accepts. */
const matching = (scan: Scanner, pattern: RegExp): boolean =>
  Option.exists(scan.peek(), (found) => pattern.test(found));

/**
 * Builds the error for the current character, or for an unexpected end of input, in the given
 * parsing context.
 */
const invalid = (scan: Scanner, context: string): Step =>
  scan.peek().pipe(
    Option.match({
      onNone: () => ({ offset: scan.size, message: "unexpected end of JSON input" }),
      onSome: (char) => ({
        offset: scan.position() + NEXT,
        message: `invalid character ${quoteChar(char)} ${context}`,
      }),
    }),
    Option.some,
  );

/** Skips whitespace between JSON tokens. */
const space = (scan: Scanner): void => {
  while (Option.exists(scan.peek(), (found) => SPACES.has(found))) {
    scan.skip();
  }
};

/** Skips a run of decimal digits. */
const digits = (scan: Scanner): void => {
  while (matching(scan, DIGIT)) {
    scan.skip();
  }
};

/** Parses one of the keywords true, false or null, failing on the first character that differs. */
const literal =
  (word: string) =>
  (scan: Scanner): Step => {
    scan.skip();
    for (const expected of Str.slice(NEXT)(word)) {
      if (!at(scan, expected)) {
        return invalid(scan, `in literal ${word} (expecting ${quoteChar(expected)})`);
      }
      scan.skip();
    }
    return OK;
  };

/** Parses the optional decimal point part of a JSON number, which needs at least one digit. */
const fraction = (scan: Scanner): Step => {
  if (!at(scan, ".")) {
    return OK;
  }
  scan.skip();
  if (!matching(scan, DIGIT)) {
    return invalid(scan, "after decimal point in numeric literal");
  }
  digits(scan);
  return OK;
};

/** Parses the optional e or E part of a JSON number with its sign and digits. */
const exponent = (scan: Scanner): Step => {
  if (!at(scan, "e") && !at(scan, "E")) {
    return OK;
  }
  scan.skip();
  if (at(scan, "+") || at(scan, "-")) {
    scan.skip();
  }
  if (!matching(scan, DIGIT)) {
    return invalid(scan, "in exponent of numeric literal");
  }
  digits(scan);
  return OK;
};

/**
 * Parses a JSON number: optional minus, an integer without leading zeros, then fraction and
 * exponent.
 */
const number = (scan: Scanner): Step => {
  if (at(scan, "-")) {
    scan.skip();
  }
  if (at(scan, "0")) {
    scan.skip();
  } else if (matching(scan, NONZERO)) {
    digits(scan);
  } else {
    return invalid(scan, "in numeric literal");
  }
  return pipe(
    fraction(scan),
    Option.orElse(() => exponent(scan)),
  );
};

/** Parses the four hexadecimal digits of a \u escape. */
const unicode = (scan: Scanner): Step => {
  scan.skip();
  for (let index = 0; index < HEX_DIGITS; index += NEXT) {
    if (!matching(scan, HEX)) {
      return invalid(scan, String.raw`in \u hexadecimal character escape`);
    }
    scan.skip();
  }
  return OK;
};

/** Parses a backslash escape inside a JSON string. */
const escape = (scan: Scanner): Step => {
  scan.skip();
  if (Option.exists(scan.peek(), (found) => ESCAPES.has(found))) {
    scan.skip();
    return OK;
  }
  if (at(scan, "u")) {
    return unicode(scan);
  }
  return invalid(scan, "in string escape code");
};

/** Tells whether the scanner is on a raw control character, which a JSON string must escape. */
const isControl = (scan: Scanner): boolean =>
  scan.peek().pipe(
    Option.flatMap(Str.codePointAt(FIRST)),
    Option.exists((code) => code < CONTROL_END),
  );

/**
 * Consumes one character or escape of a JSON string, finishing at the closing quote or on an error.
 */
const stringStep = (scan: Scanner): Option.Option<Step> => {
  if (Option.isNone(scan.peek()) || isControl(scan)) {
    return Option.some(invalid(scan, "in string literal"));
  }
  if (at(scan, '"')) {
    scan.skip();
    return Option.some(OK);
  }
  if (at(scan, "\\")) {
    return pipe(escape(scan), Option.map(Option.some));
  }
  scan.skip();
  return Option.none();
};

/** Parses a quoted JSON string from its opening quote. */
const string = (scan: Scanner): Step => {
  scan.skip();
  let done = stringStep(scan);
  while (Option.isNone(done)) {
    done = stringStep(scan);
  }
  return done.value;
};

/** Parser of one JSON value at the scanner's position. */
type Value = (scan: Scanner) => Step;

/** Parses a key, a colon and a value inside a JSON object. */
const member =
  (value: Value) =>
  (scan: Scanner): Step => {
    if (!at(scan, '"')) {
      return invalid(scan, "looking for beginning of object key string");
    }
    return pipe(
      string(scan),
      Option.orElse(() => {
        space(scan);
        if (!at(scan, ":")) {
          return invalid(scan, "after object key");
        }
        scan.skip();
        return value(scan);
      }),
    );
  };

/**
 * After an element, accepts a comma to continue or the closing bracket to finish, and errors
 * otherwise.
 */
const closes =
  (close: string, context: string) =>
  (scan: Scanner): Option.Option<Step> => {
    space(scan);
    if (at(scan, ",")) {
      scan.skip();
      return Option.none();
    }
    if (at(scan, close)) {
      scan.skip();
      return Option.some(OK);
    }
    return Option.some(invalid(scan, context));
  };

/** Parses elements of an array or members of an object until the closing bracket or an error. */
const items =
  (item: Value, after: (scan: Scanner) => Option.Option<Step>) =>
  (scan: Scanner): Step => {
    for (;;) {
      const failed = item(scan);
      if (Option.isSome(failed)) {
        return failed;
      }
      const done = after(scan);
      if (Option.isSome(done)) {
        return done.value;
      }
    }
  };

/** Parses an array or object from its opening bracket, allowing it to be empty. */
const sequence =
  (close: string, item: Value, after: (scan: Scanner) => Option.Option<Step>) =>
  (scan: Scanner): Step => {
    scan.skip();
    space(scan);
    if (at(scan, close)) {
      scan.skip();
      return OK;
    }
    return items(item, after)(scan);
  };

/** Handles what follows an object member, skipping whitespace before the next key. */
const objectAfter = (scan: Scanner): Option.Option<Step> =>
  pipe(
    closes("}", "after object key:value pair")(scan),
    Option.orElse(() => {
      space(scan);
      return Option.none();
    }),
  );

/**
 * Parser to use for a JSON value by its first character, apart from numbers.
 * @hime5 fu4.json.starts
 */
const STARTS: ReadonlyMap<string, (value: Value) => Value> = new Map<
  string,
  (value: Value) => Value
>([
  ["{", (value): Value => sequence("}", member(value), objectAfter)],
  ["[", (value): Value => sequence("]", value, closes("]", "after array element"))],
  ['"', (): Value => string],
  ["t", (): Value => literal("true")],
  ["f", (): Value => literal("false")],
  ["n", (): Value => literal("null")],
]);

/** Parses any JSON value after leading whitespace. */
const value: Value = (scan) => {
  space(scan);
  if (matching(scan, NUMBER_START)) {
    return number(scan);
  }
  return scan.peek().pipe(
    Option.flatMap((char) => Option.fromNullishOr(STARTS.get(char))),
    Option.match({
      onNone: () => invalid(scan, "looking for beginning of value"),
      onSome: (start) => start(value)(scan),
    }),
  );
};

/** Makes a scanner over the UTF-8 bytes of a text so error offsets count bytes. */
const scannerOf = (text: string): Scanner => {
  const bytes = new TextEncoder().encode(text);
  let position = FIRST;
  return {
    peek: () =>
      pipe(
        Option.fromNullishOr(bytes[position]),
        Option.map((byte) => String.fromCodePoint(byte)),
      ),
    skip: (): void => {
      position += NEXT;
    },
    position: () => position,
    size: bytes.length,
  };
};

/**
 * Finds the first syntax error of a JSON string given to fromJSON in an expression, or nothing when
 * it is valid.
 */
export const checkJson = (text: string): Option.Option<JsonError> => {
  const scan = scannerOf(text);
  return pipe(
    value(scan),
    Option.orElse(() => {
      space(scan);
      if (Option.isSome(scan.peek())) {
        return invalid(scan, "after top-level value");
      }
      return OK;
    }),
  );
};
