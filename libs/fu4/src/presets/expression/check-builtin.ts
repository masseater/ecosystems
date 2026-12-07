import { Array as Arr, Option, Order, Record as Rec, Schema, pipe } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import { ofJson } from "#/presets/expression/of-json.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import { quote, quotes } from "#/presets/text/index.ts";

import { SPECIAL } from "./availability.ts";
import { formatPlaceholders } from "./format-placeholders.ts";
import { checkJson } from "./json.ts";
import { AVAILABILITY_DOCS } from "./scope.ts";
import type { Scope } from "./scope.ts";

/**
 * A call to a built-in expression function, with its lower-cased callee, arguments and the type it
 * returns.
 */
export interface Builtin {
  readonly expr: Expr;
  readonly callee: string;
  readonly lower: string;
  readonly args: readonly Expr[];
  readonly ret: ExprType;
}

/**
 * Step of one, used to skip the format string among the arguments and to walk placeholder indexes.
 * @hime5 fu4.check-builtin.next-step
 */
const NEXT = 1;

/**
 * Size of a predicate and value pair among the arguments of case().
 * @hime5 fu4.check-builtin.case-pair
 */
const PAIR = 2;

/**
 * Remainder that shows case() was given an even number of arguments, which leaves no default.
 * @hime5 fu4.check-builtin.even-remainder
 */
const EVEN = 0;

/**
 * Reports a call to a function that is available only under certain workflow keys when it appears
 * elsewhere.
 */
const checkSpecial = (scope: Scope, call: Builtin): void => {
  for (const allowed of Option.toArray(Rec.get(SPECIAL, call.lower))) {
    if (!Arr.contains(scope.env.special, call.lower)) {
      scope.fail(
        call.expr,
        `calling function ${quote(call.callee)} is not allowed here. ${quote(call.callee)} is only available in ${quotes(allowed)}. ${AVAILABILITY_DOCS}`,
      );
    }
  }
};

/** Reports format() arguments that no placeholder uses and placeholders that no argument fills. */
const checkFormat = (scope: Scope, call: Builtin, format: string): ExprType => {
  const count = call.args.length - NEXT;
  const holders = new Set(formatPlaceholders(format));
  for (let index = 0; index < count; index += NEXT) {
    if (!holders.delete(index)) {
      scope.fail(
        call.expr,
        `format string ${quote(format)} does not contain placeholder {${String(index)}}. remove argument which is unused in the format string`,
      );
    }
  }
  for (const index of Arr.sort([...holders], Order.Number)) {
    scope.fail(
      call.expr,
      `format string ${quote(format)} contains placeholder {${String(index)}} but only ${String(count)} arguments are given to format`,
    );
  }
  return call.ret;
};

/** Decodes a string as JSON of any shape, giving nothing when it is not valid JSON. */
const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/**
 * Infers the type of the value fromJSON() returns from the JSON text, falling back to the declared
 * return type.
 */
const parsed = (call: Builtin, text: string): ExprType =>
  Option.match(decodeJson(text), { onNone: () => call.ret, onSome: ofJson });

/**
 * Reports a broken JSON literal passed to fromJSON() and otherwise infers the type of the decoded
 * value.
 */
const checkFromJson = (scope: Scope, call: Builtin, { literal, text }: Literal): ExprType =>
  Option.match(checkJson(text), {
    onNone: () => parsed(call, text),
    onSome: (error) => {
      scope.fail(
        literal,
        `broken JSON string is passed to fromJSON() at offset ${String(error.offset)}: ${error.message}`,
      );
      return call.ret;
    },
  });

/**
 * Reports a case() call whose argument count leaves no default value after the predicate and value
 * pairs.
 */
const checkCase = (scope: Scope, call: Builtin): ExprType => {
  if (call.args.length % PAIR === EVEN) {
    scope.fail(
      call.expr,
      `case() requires an odd number of arguments (pred/value pairs + default) but got ${String(call.args.length)}`,
    );
  }
  return call.ret;
};

/** A string literal argument together with its text. */
interface Literal {
  readonly literal: Expr;
  readonly text: string;
}

/**
 * Gives the literal when an argument is a string literal, so checks that need constant text can
 * run.
 */
const literalOf = (expr: Expr): Option.Option<Literal> => {
  if (expr.type === "string") {
    return Option.some({ literal: expr, text: expr.value });
  }
  return Option.none();
};

/**
 * Runs a check on the first argument when it is a string literal, and otherwise keeps the declared
 * return type.
 */
const withLiteral = (call: Builtin, then: (found: Literal) => ExprType): ExprType =>
  pipe(
    Arr.head(call.args),
    Option.flatMap(literalOf),
    Option.match({ onNone: () => call.ret, onSome: then }),
  );

/**
 * Checks a built-in function call for where it may be used and for argument problems specific to
 * format(), fromJSON() and case(), returning its type.
 */
export const checkBuiltin =
  (scope: Scope) =>
  (call: Builtin): ExprType => {
    checkSpecial(scope, call);
    if (call.lower === "format") {
      return withLiteral(call, (found) => checkFormat(scope, call, found.text));
    }
    if (call.lower === "fromjson") {
      return withLiteral(call, (found) => checkFromJson(scope, call, found));
    }
    if (call.lower === "case") {
      return checkCase(scope, call);
    }
    return call.ret;
  };
