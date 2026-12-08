import { Array as Arr, Number as Num, Option, Record as Rec, Schema, pipe } from "effect";

import type { Step } from "./degrees.ts";

/**
 * Format of a learned style table: its name, where it came from, the n-gram order and counts of
 * what follows each context.
 */
export const StyleTableSchema = Schema.Struct({
  name: Schema.String,
  source: Schema.String,
  order: Schema.Int,
  transitions: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Int)),
});

/** Learned table of how often each step follows a context of earlier steps in a style. */
export type StyleTable = typeof StyleTableSchema.Type;

/** Counts of each following step for each context of earlier steps. */
export type Transitions = StyleTable["transitions"];

/** Earlier steps found in the table, with the counts of what followed them and their total. */
export interface Context {
  readonly words: string;
  readonly next: Readonly<Record<string, number>>;
  readonly total: number;
}

/**
 * Shortest context length tried, one step.
 * @hime5 fumx.style-table.first
 */
const FIRST = 1;

/**
 * Looks up the context of the last given number of steps, keeping it only when it was seen often
 * enough.
 */
const contextOf =
  (table: StyleTable, seen: number, before: readonly Step[]) =>
  (length: number): Option.Option<Context> => {
    const words = pipe(
      Arr.takeRight(before, length),
      Arr.map((step) => step.token),
      Arr.join(" "),
    );
    return pipe(
      Rec.get(table.transitions, words),
      Option.map((next) => ({ words, next, total: Num.sumAll(Rec.values(next)) })),
      Option.filter((context) => context.total >= seen),
    );
  };

/** Table to judge against and how many times a context must have been seen to count. */
export interface Judge {
  readonly table: StyleTable;
  readonly seen: number;
}

/** Finds the longest context before a step that the table knows well enough to judge by. */
export const longestContext =
  ({ table, seen }: Judge) =>
  (before: readonly Step[]): Option.Option<Context> =>
    pipe(
      Arr.range(FIRST, Math.min(table.order, before.length)),
      Arr.reverse,
      Arr.findFirst(contextOf(table, seen, before)),
    );
