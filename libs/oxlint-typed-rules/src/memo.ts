import { Option } from "effect";

/** Defers a computation until first asked for and reuses its result afterwards. */
export const lazily = <Value>(compute: () => Value): (() => Value) => {
  const cell: { value?: Option.Option<Value> } = {};
  return () => {
    const cached = Option.flatten(Option.fromNullishOr(cell.value));
    if (Option.isSome(cached)) {
      return cached.value;
    }
    const computed = compute();
    cell.value = Option.some(computed);
    return computed;
  };
};
