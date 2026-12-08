import { Array as Arr, Predicate, pipe } from "effect";

/** Tells whether a value has a function under a name. */
const hasFunction =
  (value: unknown) =>
  (name: string): boolean =>
    Predicate.hasProperty(value, name) && Predicate.isFunction(value[name]);

/** Recognizes a native addon by the functions it must export. */
export const exposes =
  <Addon>(names: readonly Extract<keyof Addon, string>[]) =>
  (value: unknown): value is Addon =>
    pipe(names, Arr.every(hasFunction(value)));
