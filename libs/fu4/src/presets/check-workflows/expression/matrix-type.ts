import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import {
  ANY,
  BOOL,
  NULL,
  NUMBER,
  STRING,
  arrayOf,
  loose,
  merge,
  mergeAll,
  strict,
} from "#/presets/expression/index.ts";
import type { ExprType, ObjectType } from "#/presets/expression/index.ts";
import { parseGoFloat } from "#/presets/text/index.ts";
import { isExpressionAssigned } from "#/presets/workflow/index.ts";
import type { Matrix, MatrixCombinations, MatrixRow, RawValue } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv } from "./env.ts";
import { checkExprsIn } from "./scan.ts";
import { checkArrayExpr, checkObjectExpr, checkObjectType, checkOne } from "./strings.ts";

/**
 * Workflow context key under which matrix expressions are checked.
 * @hime5 fu4.check-workflows-matrix-type.strategy-key
 */
const KEY = "jobs.<job_id>.strategy";

/** Tells whether an optional field was given. */
const isSet = (value: unknown): boolean => !Predicate.isUndefined(value);

/**
 * Count of embedded expressions a matrix string must hold for its type to come from that
 * expression.
 * @hime5 fu4.check-workflows-matrix-type.single-expression
 */
const SINGLE = 1;

/**
 * YAML keywords in matrix values that stand for bool and null rather than strings.
 * @hime5 fu4.check-workflows-matrix-type.literals
 */
const LITERALS: Readonly<Record<string, ExprType>> = { true: BOOL, false: BOOL, null: NULL };

/** Infers the expression type of a plain matrix scalar: bool, null, number or else string. */
export const literalType = (value: string): ExprType => {
  const trimmed = Str.trim(value);
  return pipe(
    Rec.get(LITERALS, trimmed),
    Option.orElse(() => Option.as(parseGoFloat(trimmed), NUMBER)),
    Option.getOrElse(() => STRING),
  );
};

/** Gives the element type of an array type, if the type is one. */
const elemOf = (type: ExprType): Option.Option<ExprType> => {
  if (type.kind === "array") {
    return Option.some(type.elem);
  }
  return Option.none();
};

/** Narrows an expression type to an object type. */
const isObject = (type: ExprType): type is ObjectType => type.kind === "object";

/**
 * Infers the type of a matrix string, from its single expression when it is one, or from its
 * literal text otherwise.
 */
const stringType = (
  env: ExprEnv,
  value: Extract<RawValue, { readonly type: "string" }>,
): ExprType => {
  const typed = checkExprsIn(env)({ untrusted: false, key: KEY })({
    value: value.value,
    quoted: false,
    line: value.line,
    column: value.column,
  });
  if (!isExpressionAssigned(value.value)) {
    return literalType(value.value);
  }
  return pipe(
    typed,
    Option.filter((found) => found.length === SINGLE),
    Option.flatMap(Arr.head),
    Option.map((one) => one.type),
    Option.getOrElse(() => ANY),
  );
};

/** Infers the expression type of a raw matrix value, recursing into objects and arrays. */
export const rawType =
  (env: ExprEnv) =>
  (value: RawValue): ExprType => {
    if (value.type === "object") {
      const props = pipe(value.props, Rec.map(rawType(env)));
      return strict(props);
    }
    if (value.type === "array") {
      const elems = pipe(value.elems, Arr.map(rawType(env)));
      return arrayOf(mergeAll(elems));
    }
    return stringType(env, value);
  };

/** Merges a new type into a property's existing type, or uses it when the property is new. */
const mergedProp = (object: ObjectType, name: string, type: ExprType): ExprType =>
  Option.match(Rec.get(object.props, name), {
    onNone: () => type,
    onSome: (current) => merge(current)(type),
  });

/** Adds or widens one property of an object type. */
const withProp = (object: ObjectType, name: string, type: ExprType): ObjectType => ({
  ...object,
  props: Rec.set(object.props, name, mergedProp(object, name, type)),
});

/** Gives the element object type of an include array. */
const includedObject = (type: ExprType): Option.Option<ObjectType> =>
  pipe(elemOf(type), Option.filter(isObject));

/** Widens an object type with every property of another. */
const withProps = (base: ObjectType, extra: ObjectType): ObjectType => {
  let out = base;
  for (const [name, prop] of Rec.toEntries(extra.props)) {
    out = withProp(out, name, prop);
  }
  return out;
};

/** Drops one property from an object type. */
const withoutProp = (object: ObjectType, name: string): ObjectType => ({
  ...object,
  props: Rec.remove(object.props, name),
});

/**
 * Derives the matrix context type when the whole matrix is one expression, folding include in and
 * dropping exclude.
 */
const fromExpression = (env: ExprEnv, text: Text): ObjectType => {
  const type = pipe(checkObjectExpr(env)(text, "matrix", KEY), Option.filter(isObject));
  if (Option.isNone(type)) {
    return loose();
  }
  const include = pipe(Rec.get(type.value.props, "include"), Option.flatMap(includedObject));
  const base = withoutProp(type.value, "include");
  const merged = Option.match(include, {
    onNone: () => base,
    onSome: (extra) => withProps(base, extra),
  });
  return withoutProp(merged, "exclude");
};

/** Infers the element type of one matrix row from its expression or its listed values. */
const rowType = (env: ExprEnv, row: MatrixRow): ExprType => {
  const expression = Option.fromNullishOr(row.expression);
  if (Option.isSome(expression)) {
    return pipe(
      checkArrayExpr(env)(expression.value, "matrix row", KEY),
      Option.flatMap(elemOf),
      Option.getOrElse(() => ANY),
    );
  }
  const values = pipe(row.values, Arr.map(rawType(env)));
  return mergeAll(values);
};

/** Requires an exclude written as one expression to be an array of objects. */
const checkExcludeExpression = (env: ExprEnv, expression: Text): void => {
  const elem = pipe(checkArrayExpr(env)(expression, "exclude", KEY), Option.flatMap(elemOf));
  for (const found of Option.toArray(elem)) {
    checkObjectType(env)(expression)(found, "exclude");
  }
};

/** Type-checks the exclude section, whether one expression or a list of combinations. */
const checkExclude = (env: ExprEnv, exclude: MatrixCombinations): void => {
  const expression = Option.fromNullishOr(exclude.expression);
  if (Option.isSome(expression)) {
    checkExcludeExpression(env, expression.value);
    return;
  }
  for (const combination of exclude.combinations) {
    const each = Option.fromNullishOr(combination.expression);
    if (Option.isSome(each)) {
      checkObjectExpr(env)(each.value, "exclude", KEY);
    } else {
      for (const assign of Rec.values(combination.assigns)) {
        rawType(env)(assign.value);
      }
    }
  }
};

/** Merges the element type of an include expression into the matrix context type. */
const includeExpression = (env: ExprEnv, base: ObjectType, expression: Text): ObjectType =>
  pipe(
    checkOne(env)(expression, "include", KEY),
    Option.flatMap(elemOf),
    Option.map((elem) => merge(base)(elem)),
    Option.filter(isObject),
    Option.getOrElse(() => loose()),
  );

/** Widens the matrix context type with the properties that include combinations add. */
const withInclude = (env: ExprEnv, base: ObjectType, include: MatrixCombinations): ObjectType => {
  const expression = Option.fromNullishOr(include.expression);
  if (Option.isSome(expression)) {
    return includeExpression(env, base, expression.value);
  }
  const assigns = pipe(
    include.combinations,
    Arr.filter((combination) => !isSet(combination.expression)),
    Arr.flatMap((combination) => Rec.toEntries(combination.assigns)),
  );
  let out = base;
  for (const [name, assign] of assigns) {
    out = withProp(out, name, rawType(env)(assign.value));
  }
  return out;
};

/**
 * Infers the type of the matrix context from a job's strategy matrix, checking its expressions on
 * the way.
 */
export const matrixType =
  (env: ExprEnv) =>
  (matrix: Matrix): ObjectType => {
    const expression = Option.fromNullishOr(matrix.expression);
    if (Option.isSome(expression)) {
      return fromExpression(env, expression.value);
    }
    for (const exclude of Option.toArray(Option.fromNullishOr(matrix.exclude))) {
      checkExclude(env, exclude);
    }
    const base = strict(
      pipe(
        matrix.rows,
        Rec.map((row) => rowType(env, row)),
      ),
    );
    return Option.match(Option.fromNullishOr(matrix.include), {
      onNone: () => base,
      onSome: (include) => withInclude(env, base, include),
    });
  };
