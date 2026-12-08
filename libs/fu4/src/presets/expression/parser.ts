import { Option, Record as Rec, Result, String as Str, pipe } from "effect";

import type { CompareOp, Expr, ExprError, LogicalOp, TokenKind } from "#/presets/expression/ast.ts";
import { TOKEN } from "#/presets/expression/ast.ts";
import { quotes } from "#/presets/text/index.ts";

import { parsePrimary, unexpected } from "./primary.ts";
import { streamOf } from "./stream.ts";
import type { Stream } from "./stream.ts";

/**
 * Outcome of parsing a workflow expression together with where the parser stopped in the source.
 */
export interface Parsed {
  readonly result: Result.Result<Expr, ExprError>;
  readonly offset: number;
}

/** One precedence level of the recursive descent parser. */
type Level = (stream: Stream) => Option.Option<Expr>;

/**
 * Comparison operator tokens of the GitHub Actions expression language mapped to their syntax tree
 * operators.
 * @hime5 fu4.expression-parser.compare
 */
const COMPARE: Readonly<Record<string, CompareOp>> = {
  "<": "<",
  "<=": "<=",
  ">": ">",
  ">=": ">=",
  "==": "==",
  "!=": "!=",
};

/**
 * Description of the construct being parsed, used in the error for a bad token after a dot.
 * @hime5 fu4.expression-parser.deref-place
 */
const DEREF_PLACE =
  "object property dereference like 'a.b' or array element dereference like 'a.*'";

/**
 * Tokens allowed after a dot: a property name or the * filter.
 * @hime5 fu4.expression-parser.deref-expected
 */
const DEREF_EXPECTED: readonly TokenKind[] = ["IDENT", "*"];

/** Parses a dot access into a property lookup or an array filter on the receiver. */
const parseDeref = (stream: Stream, receiver: Expr): Option.Option<Expr> => {
  stream.next();
  const kind = stream.peek();
  if (kind === "*") {
    stream.next();
    return Option.some({ type: "array-deref", receiver });
  }
  if (kind === "IDENT") {
    return Option.some({
      type: "object-deref",
      receiver,
      property: Str.toLowerCase(stream.next().value),
    });
  }
  return unexpected(stream)(DEREF_PLACE, DEREF_EXPECTED);
};

/** Parses a bracketed index applied to an operand. */
const parseIndex =
  (parseOr: Level) =>
  (stream: Stream, operand: Expr): Option.Option<Expr> => {
    stream.next();
    const index = parseOr(stream);
    if (Option.isNone(index)) {
      return index;
    }
    if (stream.peek() !== "]") {
      return unexpected(stream)("closing bracket ']' for index access", [TOKEN.closeBracket]);
    }
    stream.next();
    return Option.some({ type: "index", operand, index: index.value });
  };

/** Parses one dot or bracket access applied to the expression parsed so far. */
const postfixStep =
  (parseOr: Level) =>
  (stream: Stream, receiver: Expr): Option.Option<Expr> => {
    if (stream.peek() === ".") {
      return parseDeref(stream, receiver);
    }
    return parseIndex(parseOr)(stream, receiver);
  };

/** Tells whether the next token starts a property or index access. */
const isPostfix = (stream: Stream): boolean => stream.peek() === "." || stream.peek() === "[";

/** Parses a primary expression followed by any chain of property and index accesses. */
const parsePostfix =
  (parseOr: Level): Level =>
  (stream) => {
    let ret = parsePrimary(parseOr)(stream);
    while (Option.isSome(ret) && isPostfix(stream)) {
      ret = postfixStep(parseOr)(stream, ret.value);
    }
    return ret;
  };

/** Parses an optional ! negation before a postfix expression. */
const parsePrefix =
  (parseOr: Level): Level =>
  (stream) => {
    if (stream.peek() !== "!") {
      return parsePostfix(parseOr)(stream);
    }
    const token = stream.next();
    return pipe(
      parsePrefix(parseOr)(stream),
      Option.map((operand): Expr => ({ type: "not", operand, token })),
    );
  };

/** Parses a comparison between two operands when a comparison operator follows the left one. */
const parseCompare =
  (parseOr: Level): Level =>
  (stream) => {
    const left = parsePrefix(parseOr)(stream);
    const op = Rec.get(COMPARE, stream.peek());
    if (Option.isNone(left) || Option.isNone(op)) {
      return left;
    }
    stream.next();
    return pipe(
      parseCompare(parseOr)(stream),
      Option.map((right): Expr => ({ type: "compare", op: op.value, left: left.value, right })),
    );
  };

/**
 * Builds a parser for a left-associative chain of && or || over operands of the next precedence.
 */
const logical =
  (op: LogicalOp, operand: Level): Level =>
  (stream) => {
    const left = operand(stream);
    if (Option.isNone(left) || stream.peek() !== op) {
      return left;
    }
    stream.next();
    return pipe(
      logical(op, operand)(stream),
      Option.map((right): Expr => ({ type: "logical", op, left: left.value, right })),
    );
  };

/** Entry point of the precedence climb, parsing || chains over && chains over comparisons. */
const parseOr: Level = (stream) =>
  logical(TOKEN.or, logical(TOKEN.and, parseCompare(parseOr)))(stream);

/** Builds the error reported when tokens remain after a complete expression. */
const remaining = (stream: Stream): ExprError => {
  const token = stream.current();
  const names = [token.kind, ...stream.drain()];
  return {
    message: `parser did not reach end of input after parsing the expression. ${names.length} remaining token(s) in the input: ${quotes(names)}`,
    line: token.line,
    column: token.column,
  };
};

/** Turns the parser state into success or the first lexer, parser or trailing token error. */
const outcome = (stream: Stream, root: Option.Option<Expr>): Result.Result<Expr, ExprError> => {
  const failure = pipe(stream.lexError(), Option.orElse(stream.parseError));
  if (Option.isSome(failure)) {
    return Result.fail(failure.value);
  }
  if (Option.isNone(root)) {
    const token = stream.current();
    return Result.fail({ message: "unknown parse error", line: token.line, column: token.column });
  }
  if (stream.peek() !== "END") {
    return Result.fail(remaining(stream));
  }
  return Result.succeed(root.value);
};

/** Parses the source of a workflow expression into its syntax tree. */
export const parse = (src: string): Parsed => {
  const stream = streamOf(src);
  const result = outcome(stream, parseOr(stream));
  return { result, offset: stream.offset() };
};
