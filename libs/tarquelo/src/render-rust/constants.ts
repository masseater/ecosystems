import { Match, Predicate } from "effect";

import { screamingSnakeCase } from "#/rust-item/index.ts";
import type { Constant } from "#/rust-item/index.ts";

import { escape } from "./rust-text.ts";

/** @hime5 tarquelo.constants.i64-limit */
const I64_LIMIT = 9_223_372_036_854_775_808;

export const constantName = ({ name }: Constant): string => screamingSnakeCase(name);

const fitsInteger = (value: number): boolean =>
  Number.isInteger(value) && Math.abs(value) < I64_LIMIT;

const fraction = (value: number): string => {
  if (Number.isInteger(value)) {
    return value.toExponential();
  }
  return String(value);
};

const typed = (value: Constant["value"]): readonly [string, string] =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => ["&str", `"${escape(text)}"`] as const),
    Match.when(Predicate.isBoolean, (flag) => ["bool", String(flag)] as const),
    Match.when(fitsInteger, (count) => ["i64", String(count)] as const),
    Match.orElse((amount) => ["f64", fraction(amount)] as const),
  );

export const constantLine = (constant: Constant): string => {
  const [type, text] = typed(constant.value);
  return `pub const ${constantName(constant)}: ${type} = ${text};`;
};
