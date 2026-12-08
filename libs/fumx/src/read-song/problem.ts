import { Array as Arr, pipe } from "effect";
import type { AstNode } from "langium";

import type { From } from "#/from.ts";

/** Error found while compiling a song, pointing at the syntax node and property it belongs to. */
export interface Problem {
  readonly node: AstNode;
  readonly property: string;
  readonly message: string;
}

/** Result of compiling a node together with the problems found on the way. */
export interface Compiled<Value> {
  readonly value: Value;
  readonly problems: readonly Problem[];
}

export type { From } from "#/from.ts";

/** Merges two values of the same kind into one. */
export type Combine<Value> = (left: Value, right: Value) => Value;

/** Builds an error located at a property of a syntax node. */
export const problemAt: From<AstNode, From<string, From<string, Problem>>> =
  (node) => (property) => (message) => ({ node, property, message });

/** Gathers the problems of several compiled results. */
export const problemsOf: From<readonly Compiled<unknown>[], readonly Problem[]> = (items) =>
  pipe(
    items,
    Arr.flatMap((item) => item.problems),
  );
