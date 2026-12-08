import { Array as Arr, Match, Number as Num, Option, pipe } from "effect";
import { AstUtils } from "langium";
import type { AstNode } from "langium";

import { isBinding, isExpression, isFn, isParam } from "#generated/langium/ast.ts";
import type {
  Binary,
  Binding,
  Builtin,
  Call,
  Expression,
  Index,
  ListLiteral,
  Song as SongNode,
  Unary,
} from "#generated/langium/ast.ts";

import { mismatchOf, returnTypeOf } from "./check-context.ts";
import type { Context, Expected } from "./check-context.ts";
import { MEASURES } from "./measures.ts";
import { elementOf, ruleOf } from "./operators.ts";
import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";
import { statementProblemsOf } from "./statement-check.ts";
import { UNKNOWN, listOf, scalar, typeName, typeOfRef, typeOfValue } from "./types.ts";
import type { Type } from "./types.ts";
import { literalValue } from "./values.ts";

/**
 * Type of a plain number, expected by arithmetic builtins and indices.
 * @hime5 fumx.check.number-type
 */
const NUMBER = scalar("number");

/**
 * Type of a truth value, expected by the not operator.
 * @hime5 fumx.check.bool-type
 */
const BOOL = scalar("bool");

/**
 * Position of the list argument passed to push.
 * @hime5 fumx.check.push-list-index
 */
const ZERO = 0;

/**
 * Position of the value passed to push, and the fewest arguments range takes.
 * @hime5 fumx.check.push-item-index
 */
const ONE = 1;

/**
 * Most arguments range takes.
 * @hime5 fumx.check.range-max-args
 */
const TWO = 2;

/** Reports a problem when an actual type does not fit the type expected at a place. */
const expectIn: From<Context, From<Expected, void>> = (context) => (expected) => {
  Option.map(mismatchOf(expected), context.report);
};

/** Types of the arguments passed to a builtin. */
const argsOf: From<Context, From<Builtin, readonly Type[]>> = (context) => (node) =>
  pipe(
    node.args,
    Arr.map((arg) => context.typeOf(arg)),
  );

/** Requires every argument of a builtin to be a number. */
const numbersIn: From<Context, From<Builtin, void>> = (context) => (node) => {
  for (const actual of argsOf(context)(node)) {
    expectIn(context)({ node, property: "args", wanted: NUMBER, actual });
  }
};

/**
 * Checks a push call and gives the list type it returns, learning the element type from the pushed
 * value when the list was empty.
 */
const pushType: From<Context, From<Builtin, Type>> = (context) => (node) => {
  const args = argsOf(context)(node);
  const list = Arr.get(args, ZERO);
  const item = Arr.get(args, ONE);
  if (Option.isNone(list) || Option.isNone(item) || list.value.kind !== "list") {
    return context.report(problemAt(node)("name")("push にはリストと足す値を渡します"));
  }
  expectIn(context)({ node, property: "args", wanted: list.value.element, actual: item.value });
  if (list.value.element.kind === "unknown") {
    return listOf(item.value);
  }
  return list.value;
};

/** Checks a builtin call such as range, push or len and gives the type it returns. */
const builtinType: From<Context, From<Builtin, Type>> = (context) => (node) =>
  Match.value(node.name).pipe(
    Match.when("range", () => {
      numbersIn(context)(node);
      if (!Num.between(node.args.length, { minimum: ONE, maximum: TWO })) {
        return context.report(problemAt(node)("name")("range には数を 1 つか 2 つ渡します"));
      }
      return listOf(NUMBER);
    }),
    Match.when("push", () => pushType(context)(node)),
    Match.when("len", () => NUMBER),
    Match.orElse(() => {
      numbersIn(context)(node);
      return NUMBER;
    }),
  );

/** Checks the argument count and types of a call to a user function and gives its return type. */
const callType: From<Context, From<Call, Type>> = (context) => (node) =>
  pipe(
    Option.fromNullishOr(node.callee.ref),
    Option.match({
      onNone: () => UNKNOWN,
      onSome: (fn) => {
        if (fn.params.length !== node.args.length) {
          return context.report(
            problemAt(node)("args")(`${fn.name} は引数を ${String(fn.params.length)} 個とります`),
          );
        }
        for (const [param, arg] of Arr.zip(fn.params, node.args)) {
          expectIn(context)({
            node: arg,
            property: "$type",
            wanted: typeOfRef(param.type),
            actual: context.typeOf(arg),
          });
        }
        return returnTypeOf(fn);
      },
    }),
  );

/**
 * Requires every item of a list literal to have the first item's type and gives the list's type.
 */
const listType: From<Context, From<ListLiteral, Type>> = (context) => (node) => {
  const items = pipe(
    node.items,
    Arr.map((item) => context.typeOf(item)),
  );
  const first = pipe(
    Arr.head(items),
    Option.getOrElse(() => UNKNOWN),
  );
  for (const [item, actual] of Arr.zip(node.items, items)) {
    expectIn(context)({ node: item, property: "$type", wanted: first, actual });
  }
  return listOf(first);
};

/** Checks the operand of not or negation and gives the result type. */
const unaryType: From<Context, From<Unary, Type>> = (context) => (node) => {
  const operand = context.typeOf(node.operand);
  if (node.operator === "not") {
    expectIn(context)({ node, property: "operand", wanted: BOOL, actual: operand });
    return BOOL;
  }
  if (operand.kind !== "unknown" && !Arr.contains(["number", ...MEASURES], operand.kind)) {
    return context.report(problemAt(node)("operator")(`${typeName(operand)} に - は使えません`));
  }
  return operand;
};

/** Checks that an index is a number and the indexed value is a list, and gives the element type. */
const indexType: From<Context, From<Index, Type>> = (context) => (node) => {
  expectIn(context)({
    node,
    property: "index",
    wanted: NUMBER,
    actual: context.typeOf(node.index),
  });
  const list = context.typeOf(node.list);
  if (list.kind === "unknown") {
    return UNKNOWN;
  }
  return Option.match(elementOf(list), {
    onNone: () => context.report(problemAt(node)("list")(`${typeName(list)} は番号で引けません`)),
    onSome: (element) => element,
  });
};

/**
 * Gives the result type of a binary operator, reporting operand types the operator does not accept.
 */
const binaryType: From<Context, From<Binary, Type>> = (context) => (node) => {
  const left = context.typeOf(node.left);
  const right = context.typeOf(node.right);
  if (left.kind === "unknown" || right.kind === "unknown") {
    return UNKNOWN;
  }
  return Option.match(ruleOf({ operator: node.operator, left, right }), {
    onNone: () =>
      context.report(
        problemAt(node)("operator")(
          `${typeName(left)} と ${typeName(right)} に ${node.operator} は使えません`,
        ),
      ),
    onSome: (rule) => rule.result,
  });
};

/** Works out the type of any expression, reporting what does not fit along the way. */
const computeType: From<Context, From<Expression, Type>> = (context) => (node) =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("$type")({
      Literal: (literal) =>
        Option.match(literalValue(literal), {
          onNone: () => context.report(problemAt(literal)("$type")("この値は読めません")),
          onSome: (value) => typeOfValue(value),
        }),
      ListLiteral: listType(context),
      Builtin: builtinType(context),
      Call: callType(context),
      Ref: (ref) =>
        pipe(
          Option.fromNullishOr(ref.target.ref),
          Option.match({
            onNone: () => UNKNOWN,
            onSome: (binding) => context.bindingType(binding),
          }),
        ),
      Group: (group) => context.typeOf(group.inner),
      Unary: unaryType(context),
      Index: indexType(context),
      Binary: binaryType(context),
    }),
  );

/** Type of a binding, from its annotation or from the value or list it takes its value from. */
const declaredType: From<Context, From<Binding, Type>> = (context) => {
  const element: From<Expression, Type> = (items) =>
    pipe(
      elementOf(context.typeOf(items)),
      Option.getOrElse(() => UNKNOWN),
    );
  return (binding) =>
    Match.value(binding).pipe(
      Match.discriminatorsExhaustive("$type")({
        Param: (param) => typeOfRef(param.type),
        Let: (node) =>
          pipe(
            Option.fromNullishOr(node.type),
            Option.match({
              onNone: () => context.typeOf(node.value),
              onSome: (type) => typeOfRef(type),
            }),
          ),
        For: (node) => element(node.items),
        Each: (node) => element(node.items),
      }),
    );
};

/**
 * Type checking context that memoizes expression types, breaks cycles between bindings and collects
 * problems.
 */
export const checkerFor: From<Problem[], Context> = (problems) => {
  const memo = new Map<AstNode, Type>();
  const visiting = new Set<AstNode>();
  const context: Context = {
    report: (problem) => {
      problems.push(problem);
      return UNKNOWN;
    },
    typeOf: (node) => memo.getOrInsertComputed(node, () => computeType(context)(node)),
    bindingType: (binding) => {
      if (visiting.has(binding)) {
        return UNKNOWN;
      }
      visiting.add(binding);
      const type = declaredType(context)(binding);
      visiting.delete(binding);
      return type;
    },
  };
  return context;
};

/** Type checks every expression, binding and statement in a song before it is evaluated. */
export const typeProblemsOf: From<SongNode, readonly Problem[]> = (song) => {
  const problems: Problem[] = [];
  const context = checkerFor(problems);
  for (const node of AstUtils.streamAst(song)) {
    if (isExpression(node)) {
      context.typeOf(node);
    }
    if (isBinding(node) && !isParam(node)) {
      context.bindingType(node);
    }
    const enclosing = Option.fromNullishOr(AstUtils.getContainerOfType(node, isFn));
    problems.push(
      ...statementProblemsOf({
        context,
        node,
        enclosing,
      }),
    );
  }
  return problems;
};
