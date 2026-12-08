import {
  Array as Arr,
  Match,
  Option,
  Order,
  Predicate,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";

import type { Evaluation } from "#/presets/expression-tree/types.ts";

import { parseNumber } from "./number.ts";

/**
 * Turkish dotless i, which GitHub's case-insensitive comparison leaves unchanged when upper-casing,
 * so strings are split around it.
 * @hime5 fu4.evaluation.dotless-i
 */
const DOTLESS = "ı";

/**
 * Fraction digits a number is rounded to before display, matching how the Actions runner prints
 * floating point results.
 * @hime5 fu4.evaluation.display-digits
 */
const DIGITS = 15;

/**
 * Numeric value that coerces to false in an Actions expression.
 * @hime5 fu4.evaluation.falsy-number
 */
const FALSY = 0;

/**
 * Number that null coerces to when an Actions expression needs a numeric operand.
 * @hime5 fu4.evaluation.null-number
 */
const NULL_NUMBER = 0;

/**
 * Comparison result meaning both operands are equal under Actions expression semantics.
 * @hime5 fu4.evaluation.equal-order
 */
const EQUAL = 0;

/**
 * Spaces of indentation used when toJSON pretty-prints a value, as the runner does.
 * @hime5 fu4.evaluation.json-indent
 */
const INDENT = 2;

/**
 * JSON null that non-finite numbers and null values become when serialized.
 * @hime5 fu4.evaluation.json-null
 */
const JSON_NULL: Schema.Json = Option.getOrNull(Option.none());

/**
 * Schema that converts between JSON text and parsed JSON, pretty-printed like the runner's toJSON
 * output.
 */
const JsonText = Schema.fromJsonString(Schema.Json, { space: INDENT });

/** Decodes JSON text for fromJSON, giving nothing when the text is not valid JSON. */
const parseJson = Schema.decodeUnknownOption(JsonText);

/** Encodes a JSON value back to indented text for toJSON. */
const printJson = Schema.encodeResult(JsonText);

/** Wraps text as a string result of an Actions expression. */
export const stringOf = (value: string): Evaluation => ({ type: "string", value });

/** Wraps a truth value as a boolean result of an Actions expression. */
export const booleanOf = (value: boolean): Evaluation => ({ type: "boolean", value });

/**
 * Coerces an expression result to truthiness the way GitHub Actions does, where empty strings,
 * zero, NaN and null are false.
 */
export const asBoolean: (value: Evaluation) => boolean = Match.type<Evaluation>().pipe(
  Match.discriminatorsExhaustive("type")({
    boolean: (value) => value.value,
    null: () => false,
    number: (value) => value.value !== FALSY && !Number.isNaN(value.value),
    string: (value) => !Str.isEmpty(value.value),
    array: () => true,
    object: () => true,
  }),
);

/**
 * Coerces an expression result to a number with Actions rules, where null is zero and arrays and
 * objects are NaN.
 */
export const asNumber: (value: Evaluation) => number = Match.type<Evaluation>().pipe(
  Match.discriminatorsExhaustive("type")({
    string: (value) => parseNumber(value.value),
    number: (value) => value.value,
    boolean: (value) => Number(value.value),
    null: () => NULL_NUMBER,
    array: () => Number.NaN,
    object: () => Number.NaN,
  }),
);

/**
 * Upper-cases text for case-insensitive comparison while keeping the Turkish dotless i intact, as
 * the runner does.
 */
export const upperSpecial = (value: string): string =>
  pipe(Str.split(DOTLESS)(value), Arr.map(Str.toUpperCase), Arr.join(DOTLESS));

/**
 * Renders a number as the runner prints it, with infinities spelled out and integers without a
 * fraction.
 */
const formatNumber = (value: number): string => {
  if (value === Number.POSITIVE_INFINITY) {
    return "Infinity";
  }
  if (value === Number.NEGATIVE_INFINITY) {
    return "-Infinity";
  }
  const rounded = Number(value.toFixed(DIGITS));
  if (Number.isInteger(rounded)) {
    return BigInt(rounded).toString();
  }
  return String(rounded);
};

/**
 * Converts an expression result to the text it becomes when interpolated into a workflow, such as
 * Array or Object for structures.
 */
export const display: (value: Evaluation) => string = Match.type<Evaluation>().pipe(
  Match.discriminatorsExhaustive("type")({
    string: (value) => value.value,
    number: (value) => formatNumber(value.value),
    boolean: (value) => String(value.value),
    null: () => "",
    array: () => "Array",
    object: () => "Object",
  }),
);

/** Orders two numbers, giving nothing when either is NaN because NaN compares as unordered. */
const compareNumbers = (left: number, right: number): Option.Option<number> =>
  Option.liftPredicate(
    Order.Number(left, right),
    () => !Number.isNaN(left) && !Number.isNaN(right),
  );

/**
 * Orders two expression results with Actions semantics: like types compare directly, strings
 * case-insensitively, everything else numerically.
 */
export const semaCompare =
  (left: Evaluation) =>
  (right: Evaluation): Option.Option<number> => {
    if (left.type === "null" && right.type === "null") {
      return Option.some(EQUAL);
    }
    if (left.type === "boolean" && right.type === "boolean") {
      return Option.some(Order.Boolean(left.value, right.value));
    }
    if (left.type === "string" && right.type === "string") {
      return Option.some(Order.String(upperSpecial(left.value), upperSpecial(right.value)));
    }
    return compareNumbers(asNumber(left), asNumber(right));
  };

/** Tells whether two expression results are equal under Actions loose equality. */
export const semaEquals =
  (left: Evaluation) =>
  (right: Evaluation): boolean =>
    Option.exists(semaCompare(left)(right), (order) => order === EQUAL);

/** Tells whether an expression result is a scalar rather than an array or object. */
export const isPrimitive = (value: Evaluation): boolean =>
  value.type !== "array" && value.type !== "object";

/** Narrows a parsed JSON structure to an array. */
const isJsonArray = (value: Schema.JsonArray | Schema.JsonObject): value is Schema.JsonArray =>
  Arr.isArray(value);

/** Tells whether a parsed JSON value is an array or object rather than a scalar. */
const isStructure = (value: Schema.Json): value is Schema.JsonArray | Schema.JsonObject =>
  Arr.isArray(value) || Predicate.isObject(value);

/** Converts a parsed JSON scalar into the matching expression result. */
const fromJsonScalar = (value: string | number | boolean | null): Evaluation => {
  if (Predicate.isNull(value)) {
    return { type: "null" };
  }
  if (Predicate.isBoolean(value)) {
    return booleanOf(value);
  }
  if (Predicate.isNumber(value)) {
    return { type: "number", value };
  }
  return stringOf(value);
};

/** Converts any parsed JSON value, recursively, into an expression result. */
const fromJsonValue = (value: Schema.Json): Evaluation => {
  if (!isStructure(value)) {
    return fromJsonScalar(value);
  }
  if (isJsonArray(value)) {
    return { type: "array", items: pipe(value, Arr.map(fromJsonValue)) };
  }
  const entries = pipe(
    Rec.toEntries(value),
    Arr.map(([key, each]) => [key, fromJsonValue(each)] as const),
  );
  return { type: "object", entries: new Map(entries) };
};

/** Evaluates fromJSON on constant text, giving nothing when the text does not parse. */
export const fromJson = (text: string): Option.Option<Evaluation> =>
  pipe(parseJson(text), Option.map(fromJsonValue));

/** Serializes a number as JSON, writing null for infinities and NaN since JSON cannot hold them. */
const jsonNumber = (value: number): Schema.Json => {
  if (Number.isFinite(value)) {
    return value;
  }
  return JSON_NULL;
};

/** Converts an expression result, recursively, into a plain JSON value. */
const toJsonValue: (value: Evaluation) => Schema.Json = Match.type<Evaluation>().pipe(
  Match.discriminatorsExhaustive("type")({
    null: () => JSON_NULL,
    number: (value) => jsonNumber(value.value),
    array: (value) => pipe(value.items, Arr.map(toJsonValue)),
    object: (value) =>
      pipe(
        [...value.entries],
        Arr.map(([key, each]) => [key, toJsonValue(each)] as const),
        Rec.fromEntries,
      ),
    string: (value) => value.value,
    boolean: (value) => value.value,
  }),
);

/** Evaluates toJSON, printing an expression result as indented JSON text. */
export const toJson = (value: Evaluation): string =>
  Result.getOrThrow(printJson(toJsonValue(value)));
