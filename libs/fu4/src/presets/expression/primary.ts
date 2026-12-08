import { Option, Record as Rec, String as Str, pipe } from "effect";

import type { Expr, TokenKind } from "#/presets/expression/ast.ts";
import { TOKEN } from "#/presets/expression/ast.ts";
import { quote, quotes } from "#/presets/text/index.ts";

import { intLiteralError } from "./int-literal.ts";
import type { Stream } from "./stream.ts";

/** Parser of one expression from a token stream, none when it failed. */
export type Parse = (stream: Stream) => Option.Option<Expr>;

/**
 * Token kinds that can start a primary expression, listed when something else is found.
 * @hime5 fu4.expression-primary.start-tokens
 */
const PRIMARY: readonly TokenKind[] = ["IDENT", "(", "INTEGER", "FLOAT", "STRING"];

/**
 * Single quotes that open and close a string literal, stripped to get its content.
 * @hime5 fu4.expression-primary.string-delimiters
 */
const STRING_DELIMITERS = /^'|'$/gu;

/**
 * Doubled single quote standing for one quote inside a string literal.
 * @hime5 fu4.expression-primary.escaped-quote
 */
const ESCAPED_QUOTE = /''/gu;

/**
 * Single quote an escaped pair turns back into.
 * @hime5 fu4.expression-primary.quote
 */
const QUOTE = "'";

/** Names the next token, or the end of input, for parse errors. */
const describe = (stream: Stream): string => {
  if (stream.peek() === "END") {
    return "end of input";
  }
  return `token ${quote(stream.peek())}`;
};

/** Reports the first unexpected token with what was being parsed and the kinds expected. */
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

/**
 * Reads the comma or closing parenthesis after a call argument, telling whether the list closed.
 */
const argEnd = (stream: Stream): Option.Option<boolean> => {
  if (stream.peek() !== "," && stream.peek() !== ")") {
    unexpected(stream)("arguments of function call", [TOKEN.comma, TOKEN.closeParen]);
    return Option.none();
  }
  return Option.some(stream.next().kind === ")");
};

/** Parses the arguments of a function call up to its closing parenthesis. */
const parseArgs =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<readonly Expr[]> => {
    const args: Expr[] = [];
    if (stream.peek() === ")") {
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

/** Parses a name as a function call, null, a boolean or a variable reference. */
const parseIdent =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<Expr> => {
    const token = stream.next();
    if (stream.peek() === "(") {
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

/** Parses an expression in parentheses. */
const parseNested =
  (parseOr: Parse) =>
  (stream: Stream): Option.Option<Expr> => {
    stream.next();
    const nested = parseOr(stream);
    if (Option.isNone(nested)) {
      return nested;
    }
    if (stream.peek() !== ")") {
      return unexpected(stream)("closing ')' of nested expression (...)", [TOKEN.closeParen]);
    }
    stream.next();
    return nested;
  };

/** Parses an integer literal, reporting the error GitHub gives for an invalid one. */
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

/** Parses a float literal, reporting one out of range the way GitHub's Go parser does. */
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

/** Parses a single-quoted string literal into its unescaped value. */
const parseString = (stream: Stream): Option.Option<Expr> => {
  const token = stream.next();
  const inner = Str.replaceAll(STRING_DELIMITERS, "")(token.value);
  return Option.some({ type: "string", value: Str.replaceAll(ESCAPED_QUOTE, QUOTE)(inner), token });
};

/**
 * Parser for each token kind that starts a primary expression.
 * @hime5 fu4.expression-primary.parsers
 */
const PARSERS: Readonly<Record<string, (parseOr: Parse) => Parse>> = {
  IDENT: parseIdent,
  "(": parseNested,
  INTEGER: () => parseInt,
  FLOAT: () => parseFloat,
  STRING: () => parseString,
};

/**
 * Parses a literal, variable, function call or parenthesized expression, the operands of every
 * operator.
 */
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
