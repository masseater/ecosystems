import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { Amount, Automation } from "#/song/index.ts";
import { barsOf, decibelsOf, hertzOf, millisecondsOf, semitonesOf, shareOf } from "#/units.ts";
import type { Amount as AmountNode, Automation as AutomationNode } from "#generated/langium/ast.ts";

import type { From } from "./problem.ts";

/**
 * Suffixes an automation amount may carry, each with the unit it names and how to read its value.
 * @hime5 fumx.automation.units
 */
const UNITS = [
  { suffix: "Hz", unit: "hertz", read: hertzOf },
  { suffix: "dB", unit: "decibels", read: decibelsOf },
  { suffix: "%", unit: "share", read: shareOf },
  { suffix: "ms", unit: "milliseconds", read: millisecondsOf },
  { suffix: "st", unit: "semitones", read: semitonesOf },
] as const;

/** Reads an automation endpoint into a value with its unit, falling back to a plain number. */
const amountOf: From<AmountNode, Amount> = (node) => {
  const { value } = node;
  if (typeof value === "number") {
    return { unit: "number", value };
  }
  return pipe(
    UNITS,
    Arr.findFirst(({ suffix }) => Str.endsWith(suffix)(value)),
    Option.match({
      onNone: () => ({ unit: "number", value: Number(value) }),
      onSome: ({ unit, read }) => ({ unit, value: read(value) }),
    }),
  );
};

/**
 * Full name of the parameter an automation targets, including a field after a dot when one is
 * given.
 */
export const parameterOf: From<AutomationNode, string> = (node) =>
  pipe(
    Option.fromNullishOr(node.field),
    Option.match({ onNone: () => node.parameter, onSome: (field) => `${node.parameter}.${field}` }),
  );

/** Turns an automation statement in a bar into a song automation at that bar's position. */
export const automationOf =
  (where: Pick<Automation, "bar" | "start">): From<AutomationNode, Automation> =>
  (node) => ({
    ...where,
    target: node.target.$refText,
    parameter: parameterOf(node),
    from: amountOf(node.from),
    to: amountOf(node.to),
    bars: barsOf(node.span),
    curve: node.curve ?? "linear",
  });
