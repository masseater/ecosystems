import { Array as Arr, Option, Record as Rec } from "effect";

import type { Entry } from "./mapping.ts";
import { unexpectedKey } from "./sequence.ts";
import type { Sink } from "./sink.ts";

/** Updates the parse state with one key of a YAML mapping. */
export type Handler<State> = (state: State, entry: Entry) => State;

/** Handlers paired with the mapping key each one reads. */
export type Handlers<State> = readonly (readonly [string, Handler<State>])[];

/**
 * Entries of a mapping, the starting state, the handler per key and the fallback for keys no
 * handler knows.
 */
export interface FoldInput<State> {
  readonly entries: readonly Entry[];
  readonly initial: State;
  readonly handlers: Handlers<State>;
  readonly unknown: Handler<State>;
}

/**
 * Builds a parsed value by running each mapping entry through the handler registered for its key.
 */
export const foldEntries = <State>(input: FoldInput<State>): State => {
  const table = Rec.fromEntries(input.handlers);
  return Arr.reduce(input.entries, input.initial, (state, entry) =>
    Option.getOrElse(Rec.get(table, entry.id), () => input.unknown)(state, entry),
  );
};

/**
 * Where to report an unexpected key: the sink, the section name and the keys that section allows.
 */
export interface RejectInput {
  readonly sink: Sink;
  readonly section: string;
  readonly expected: readonly string[];
}

/**
 * Fallback handler that reports a key the section does not allow and leaves the state unchanged.
 */
export const rejecting =
  <State>(input: RejectInput): Handler<State> =>
  (state, entry) => {
    unexpectedKey(input.sink)({ key: entry.key, section: input.section, expected: input.expected });
    return state;
  };

/**
 * Handler builders that store a parsed entry under a field, always or only when parsing produced a
 * value.
 */
export interface Setters<State> {
  readonly set: <Key extends keyof State>(
    key: Key,
    parse: (entry: Entry) => State[Key],
  ) => Handler<State>;
  readonly setSome: <Key extends keyof State>(
    key: Key,
    parse: (entry: Entry) => Option.Option<NonNullable<State[Key]>>,
  ) => Handler<State>;
}

/** Creates handler builders that write a parsed entry into one field of the state. */
export const setters = <State>(): Setters<State> => ({
  set: (key, parse) => (state, entry) => ({ ...state, [key]: parse(entry) }),
  setSome: (key, parse) => (state, entry) =>
    Option.match(parse(entry), {
      onNone: () => state,
      onSome: (value): State => ({ ...state, [key]: value }),
    }),
});

/**
 * Handler body that accepts a key without changing anything, for keys that are allowed but not
 * needed.
 */
export const keep = <State>(state: State): State => state;
