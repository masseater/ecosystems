import { Option, Record as Rec, String as Str, pipe } from "effect";

import type { Expr, TokenKind } from "#/presets/expression/ast.ts";
import { TOKEN } from "#/presets/expression/ast.ts";
import { quote, quotes } from "#/presets/text/index.ts";

import { intLiteralError } from "./int-literal.ts";
import type { Stream } from "./stream.ts";

/** @hime5 fu4.expression-primary.parse */
export type Parse = (stream: Stream) => Option.Option<Expr>;

/** @hime5 fu4.expression-primary.start-tokens */
const PRIMARY: readonly TokenKind[] = [
  TOKEN.ident,
  TOKEN.openParen,
  TOKEN.integer,
  TOKEN.float,
  TOKEN.string,
];

/** @hime5 fu4.expression-primary.escaped-quote */
const ESCAPED_QUOTE = "''";

/** @hime5 fu4.expression-primary.quote */
const QUOTE = "'";

/** @hime5 fu4.expression-primary.start */
const START = 0;

const stripLeadingQuote = (value: string): string => {
  if (Str.startsWith(QUOTE)(value)) {
    return Str.slice(QUOTE.length)(value);
  }
  return value;
};

const stripQuotes = (value: string): string => {
  const withoutLeading = stripLeadingQuote(value);
  if (Str.endsWith(QUOTE)(withoutLeading)) {
    return Str.slice(START, -QUOTE.length)(withoutLeading);
  }
  return withoutLeading;
};

const describe = (stream: Stream): string => {
  if (stream.peek() === TOKEN.end) {
    return "end of input";
  }
  return `token ${quote(stream.peek())}`;
};

export const unexpected =
  (stream: Stream) =>
  (place: string, expected: readonly TokenKind[]): Option.Option<Expr> => {
    if (!stream.failed()) {
      stream.fail(
        `unexpected ${describe(stream)} while parsing ${place}. expecting ${quotes(expected)}`,
      );
    }
    return Option.none();
  };

const argEnd = (stream: Stream): Option.Option<boolean> => {
  if (stream.peek() !== TOKEN.comma && stream.peek() !== TOKEN.closeParen) {
    unexpected(stream)("arguments of function call", [TOKEN.comma, TOKEN.closeParen]);
    return Option.none();
  }
  return Option.some(stream.next().kind === TOKEN.closeParen);
};

const parseArgs =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<readonly Expr[]> => {
    const args: Expr[] = [];
    if (stream.peek() === TOKEN.closeParen) {
      stream.next();
      return Option.some(args);
    }
    for (;;) {
      const closed = pipe(
        parseOr(stream),
        Option.flatMap((arg) => {
          args.push(arg);
          return argEnd(stream);
        }),
      );
      if (Option.isNone(closed) || closed.value) {
        return Option.as(closed, args);
      }
    }
  };

const parseIdent =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<Expr> => {
    const token = stream.next();
    if (stream.peek() === TOKEN.openParen) {
      stream.next();
      return pipe(
        parseArgs(parseOr)(stream),
        Option.map((args): Expr => ({ type: "call", callee: token.value, args, token })),
      );
    }
    if (token.value === "null") {
      return Option.some({ type: "null", token });
    }
    if (token.value === "true" || token.value === "false") {
      return Option.some({ type: "bool", token });
    }
    return Option.some({ type: "variable", name: Str.toLowerCase(token.value), token });
  };

const parseNested =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<Expr> => {
    stream.next();
    const nested = parseOr(stream);
    if (Option.isNone(nested)) {
      return nested;
    }
    if (stream.peek() !== TOKEN.closeParen) {
      return unexpected(stream)("closing ')' of nested expression (...)", [TOKEN.closeParen]);
    }
    stream.next();
    return nested;
  };

const parseInt = (stream: Stream): Option.Option<Expr> => {
  const text = stream.current().value;
  return Option.match(intLiteralError(text), {
    onNone: () => Option.some<Expr>({ type: "int", token: stream.next() }),
    onSome: (error) => {
      stream.fail(`parsing invalid integer literal ${quote(text)}: ${error}`);
      return Option.none();
    },
  });
};

const parseFloat = (stream: Stream): Option.Option<Expr> => {
  const text = stream.current().value;
  if (Number.isFinite(Number(text))) {
    return Option.some({ type: "float", token: stream.next() });
  }
  stream.fail(
    `parsing invalid float literal ${quote(text)}: strconv.ParseFloat: parsing ${quote(text)}: value out of range`,
  );
  return Option.none();
};

const parseString = (stream: Stream): Option.Option<Expr> => {
  const token = stream.next();
  const inner = stripQuotes(token.value);
  return Option.some({ type: "string", value: Str.replaceAll(ESCAPED_QUOTE, QUOTE)(inner), token });
};

/** @hime5 fu4.expression-primary.parsers */
const PARSERS: Readonly<Record<string, (parseOr: Parse) => Parse>> = {
  IDENT: parseIdent,
  "(": parseNested,
  INTEGER: () => parseInt,
  FLOAT: () => parseFloat,
  STRING: () => parseString,
};

export const parsePrimary =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<Expr> =>
    pipe(
      Rec.get(PARSERS, stream.peek()),
      Option.match({
        onNone: () =>
          unexpected(stream)(
            "variable access, function call, null, bool, int, float or string",
            PRIMARY,
          ),
        onSome: (parser) => parser(parseOr)(stream),
      }),
    );
