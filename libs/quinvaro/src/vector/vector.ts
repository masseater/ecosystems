import { Array as Arr, Function as Fn, Number as Num, Option, pipe } from "effect";

/** @hime5 quinvaro.vector.arity */
const ARITY = 2;

/** @hime5 quinvaro.vector.empty-length */
const EMPTY_LENGTH = 0;

export const dot: {
  (right: readonly number[]): (left: readonly number[]) => number;
  (left: readonly number[], right: readonly number[]): number;
} = Fn.dual(ARITY, (left: readonly number[], right: readonly number[]): number =>
  Num.sumAll(Arr.zipWith(left, right, Num.multiply)),
);

export const normalize = (vector: readonly number[]): readonly number[] =>
  pipe(
    Math.sqrt(dot(vector, vector)),
    Option.liftPredicate((length) => length > EMPTY_LENGTH),
    Option.match({
      onNone: () => vector,
      onSome: (length) =>
        pipe(
          vector,
          Arr.map((value) => value / length),
        ),
    }),
  );
