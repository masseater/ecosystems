import { Array as Arr, Order } from "effect";

import type { Diagnostic } from "#/config/index.ts";

/** Sorts findings by file path, then line, column and message, so output is stable between runs. */
const byPosition: Order.Order<Diagnostic> = Order.combineAll([
  Order.mapInput(Order.String, (found: Diagnostic) => found.path),
  Order.mapInput(Order.Number, (found: Diagnostic) => found.line),
  Order.mapInput(Order.Number, (found: Diagnostic) => found.column),
  Order.mapInput(Order.String, (found: Diagnostic) => found.message),
]);

/** Tells whether two findings are duplicates: same place, message and rule. */
const same = (left: Diagnostic, right: Diagnostic): boolean =>
  left.path === right.path &&
  left.line === right.line &&
  left.column === right.column &&
  left.message === right.message &&
  left.rule === right.rule;

/** Sorts findings by position and drops duplicates reported more than once. */
export const ordered = (found: readonly Diagnostic[]): readonly Diagnostic[] =>
  Arr.dedupeWith(Arr.sort(found, byPosition), same);
