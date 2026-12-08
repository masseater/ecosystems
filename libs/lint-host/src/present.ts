import { Function as Fn, Option } from "effect";

/**
 * Argument count that marks a call of a dual function as data first.
 * @hime5 lint-host.present.data-first-arity
 */
const DATA_FIRST_ARITY = 2;

/** Adds fields only when an optional value is present. */
export const present: {
  <Value, Fields extends object>(
    build: (value: Value) => Fields,
  ): (value: Option.Option<Value>) => Partial<Fields>;
  <Value, Fields extends object>(
    value: Option.Option<Value>,
    build: (value: Value) => Fields,
  ): Partial<Fields>;
} = Fn.dual(
  DATA_FIRST_ARITY,
  <Value, Fields extends object>(
    value: Option.Option<Value>,
    build: (value: Value) => Fields,
  ): Partial<Fields> => Option.match(value, { onNone: (): Partial<Fields> => ({}), onSome: build }),
);
