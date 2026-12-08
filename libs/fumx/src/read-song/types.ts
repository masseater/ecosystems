import { Array as Arr, Match } from "effect";

import type { TypeRef } from "#generated/langium/ast.ts";

import type { From } from "./problem.ts";
import type { Value } from "./values.ts";

/** Kinds of single values the song language checks, every value kind except lists. */
export type Scalar = Exclude<Value["kind"], "list">;

/**
 * Static type of an expression in the song language: a scalar, a list of an element type, or not
 * yet known.
 */
export type Type =
  | { readonly kind: Scalar }
  | { readonly kind: "list"; readonly element: Type }
  | { readonly kind: "unknown" };

/**
 * Type that fits anything, used when an expression's type cannot be determined so the checker does
 * not report twice.
 * @hime5 fumx.types.unknown
 */
export const UNKNOWN: Type = { kind: "unknown" };

/**
 * Units a value can carry keyed by themselves, so code names a unit rather than spelling it.
 * @hime5 fumx.types.measure-by-name
 */
export const MEASURE = {
  decibels: "decibels",
  percent: "percent",
  hertz: "hertz",
  time: "time",
  semitones: "semitones",
} as const;

/**
 * Value kinds that carry a unit and so take part in arithmetic like plain numbers.
 * @hime5 fumx.types.measures
 */
export const MEASURES = [
  MEASURE.decibels,
  MEASURE.percent,
  MEASURE.hertz,
  MEASURE.time,
  MEASURE.semitones,
] as const;

/** Type of a single value of the given kind. */
export const scalar: From<Scalar, Type> = (kind) => ({ kind });

/** Type of a list whose items have the given type. */
export const listOf: From<Type, Type> = (element) => ({ kind: "list", element });

/** Reads a type annotation written in a song into its static type. */
export const typeOfRef: From<TypeRef, Type> = (node) =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("$type")({
      ListType: (list) => listOf(typeOfRef(list.element)),
      ScalarType: (type) => scalar(type.name),
    }),
  );

/**
 * Tells whether a value of one type may be used where another is expected, treating unknown as
 * compatible.
 */
export const fits: From<Type, From<Type, boolean>> = (expected) => (actual) => {
  if (expected.kind === "unknown" || actual.kind === "unknown") {
    return true;
  }
  if (expected.kind === "list" && actual.kind === "list") {
    return fits(expected.element)(actual.element);
  }
  return expected.kind === actual.kind;
};

/** Text naming a type in problem messages, with lists in brackets. */
export const typeName: From<Type, string> = (type) => {
  if (type.kind === "list") {
    return `[${typeName(type.element)}]`;
  }
  return type.kind;
};

/** Static type of an evaluated value, taking a list's element type from its first item. */
export const typeOfValue: From<Value, Type> = (value) => {
  if (value.kind !== "list") {
    return scalar(value.kind);
  }
  return listOf(
    Arr.match(value.items, {
      onEmpty: () => UNKNOWN,
      onNonEmpty: (items) => typeOfValue(Arr.headNonEmpty(items)),
    }),
  );
};
