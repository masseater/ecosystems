import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 fu4.args.predicate */
export type Predicate = (arg: string) => boolean;

/** @hime5 fu4.args.rest */
export type Rest = Option.Option<readonly string[]>;

/** @hime5 fu4.args.taken */
export interface Taken {
  readonly value: string;
  readonly rest: readonly string[];
}

/** @hime5 fu4.args.next-offset */
const NEXT = 1;

export const is =
  (...values: readonly string[]): Predicate =>
  (arg) =>
    values.includes(arg);

export const isNot =
  (...values: readonly string[]): Predicate =>
  (arg) =>
    !values.includes(arg);

export const startsWith =
  (prefix: string): Predicate =>
  (arg) =>
    Str.startsWith(prefix)(arg);

export const isOption: Predicate = startsWith("-");

export const isOperand: Predicate = (arg) => !isOption(arg);

export const take =
  (predicate: Predicate) =>
  (args: readonly string[]): Option.Option<Taken> =>
    pipe(
      args,
      Arr.findFirstWithIndex(predicate),
      Option.map(([value, index]) => ({ value, rest: Arr.drop(args, index + NEXT) })),
    );

export const next = (args: readonly string[]): Option.Option<Taken> => take(() => true)(args);

export const after =
  (predicate: Predicate) =>
  (rest: Option.Option<readonly string[]>): Rest =>
    pipe(
      rest,
      Option.flatMap(take(predicate)),
      Option.map((taken) => taken.rest),
    );

export const passes =
  (...predicates: readonly Predicate[]) =>
  (rest: Option.Option<readonly string[]>): Rest =>
    Arr.matchLeft(predicates, {
      onEmpty: () => rest,
      onNonEmpty: (head, tail) => pipe(rest, after(head), passes(...tail)),
    });

const through =
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): Rest =>
    passes(...predicates)(Option.some(args));

export const reaches =
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): boolean =>
    Option.isSome(through(...predicates)(args));

export const reachesWithout =
  (forbidden: Predicate) =>
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): boolean =>
    Option.exists(through(...predicates)(args), Arr.every(forbidden));
