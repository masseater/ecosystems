import { Array as Arr, Number as Num, Option, pipe } from "effect";

/** @hime5 quinvaro.number.zero */
const ZERO = 0;

export const finiteOrZero = (value: number): number => {
  if (Number.isFinite(value)) {
    return value;
  }
  return ZERO;
};

export const mean = (values: readonly number[]): Option.Option<number> =>
  pipe(
    Option.liftPredicate(values, Arr.isReadonlyArrayNonEmpty),
    Option.map((present) => Num.sumAll(present) / present.length),
  );
