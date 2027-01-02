import { Array as Arr, Number as Num, Option, pipe } from "effect";

/** @hime5 quinvaro.number.fallback-number */
const FALLBACK_NUMBER = 0;

export const finiteOrZero = (value: number): number => {
  if (Number.isFinite(value)) {
    return value;
  }
  return FALLBACK_NUMBER;
};

export const mean = (values: readonly number[]): Option.Option<number> =>
  pipe(
    Option.liftPredicate(values, Arr.isReadonlyArrayNonEmpty),
    Option.map((present) => Num.sumAll(present) / present.length),
  );
