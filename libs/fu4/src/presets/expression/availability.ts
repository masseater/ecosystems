import type { Option } from "effect";
import { Array as Arr, Order, Record as Rec, pipe } from "effect";

import availability from "#/presets/upstream/availability.json" with { type: "json" };

/** Contexts and special functions GitHub allows in expressions at one workflow key. */
export interface Availability {
  readonly contexts: readonly string[];
  readonly functions: readonly string[];
}

/**
 * Upstream table of what each workflow key allows in expressions.
 * @hime5 fu4.expression-availability.keys
 */
const KEYS: Readonly<Record<string, Availability>> = availability;

/** Looks up what a workflow key allows in expressions. */
export const workflowKey = (key: string): Option.Option<Availability> => Rec.get(KEYS, key);

/** Orders table entries by workflow key so the derived lists are stable. */
const byKey = Order.mapInput(Order.String, ([key]: readonly [string, Availability]) => key);

/**
 * Workflow keys where each special function, such as success or hashFiles, may be called.
 * @hime5 fu4.expression-availability.special-functions
 */
export const SPECIAL: Readonly<Record<string, readonly string[]>> = pipe(
  Arr.sort(Rec.toEntries(KEYS), byKey),
  Arr.flatMap(([key, found]) =>
    pipe(
      found.functions,
      Arr.map((name) => [name, key] as const),
    ),
  ),
  Arr.groupBy(([name]) => name),
  Rec.map((pairs) =>
    pipe(
      pairs,
      Arr.map(([, key]) => key),
    ),
  ),
);
