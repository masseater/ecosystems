import { Array as Arr, Option, String as Str, pipe } from "effect";

/** Test applied to one command-line argument. */
export type Predicate = (arg: string) => boolean;

/** Arguments left after a match, or nothing when the match failed. */
export type Rest = Option.Option<readonly string[]>;

/** An argument that matched and the arguments after it. */
export interface Taken {
  readonly value: string;
  readonly rest: readonly string[];
}

/**
 * Offset from a matched argument to the first one after it.
 * @hime5 fu4.args.next-offset
 */
const NEXT = 1;

/** Matches an argument equal to any of the given values. */
export const is =
  (...values: readonly string[]): Predicate =>
  (arg) =>
    values.includes(arg);

/** Matches an argument equal to none of the given values. */
export const isNot =
  (...values: readonly string[]): Predicate =>
  (arg) =>
    !values.includes(arg);

/** Matches an argument beginning with a prefix. */
export const startsWith =
  (prefix: string): Predicate =>
  (arg) =>
    Str.startsWith(prefix)(arg);

/** Matches a flag argument, one starting with a dash. */
export const isOption: Predicate = startsWith("-");

/** Matches a positional argument, one that is not a flag. */
export const isOperand: Predicate = (arg) => !isOption(arg);

/** Finds the first argument that matches and returns it with the arguments after it. */
export const take =
  (predicate: Predicate) =>
  (args: readonly string[]): Option.Option<Taken> =>
    pipe(
      args,
      Arr.findFirstWithIndex(predicate),
      Option.map(([value, index]) => ({ value, rest: Arr.drop(args, index + NEXT) })),
    );

/** Takes the first argument whatever it is. */
export const next = (args: readonly string[]): Option.Option<Taken> => take(() => true)(args);

/** Skips past the first argument that matches, keeping what follows. */
export const after =
  (predicate: Predicate) =>
  (rest: Option.Option<readonly string[]>): Rest =>
    pipe(
      rest,
      Option.flatMap(take(predicate)),
      Option.map((taken) => taken.rest),
    );

/** Requires arguments matching each test in order, keeping what follows the last. */
export const passes =
  (...predicates: readonly Predicate[]) =>
  (rest: Option.Option<readonly string[]>): Rest =>
    Arr.matchLeft(predicates, {
      onEmpty: () => rest,
      onNonEmpty: (head, tail) => pipe(rest, after(head), passes(...tail)),
    });

/** Starts an ordered match from a full argument list. */
const through =
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): Rest =>
    passes(...predicates)(Option.some(args));

/**
 * Tells whether a command's arguments contain matches for each test in order, as when spotting a
 * subcommand.
 */
export const reaches =
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): boolean =>
    Option.isSome(through(...predicates)(args));

/**
 * Tells whether arguments match in order and every argument after the last match passes a guard.
 */
export const reachesWithout =
  (forbidden: Predicate) =>
  (...predicates: readonly Predicate[]) =>
  (args: readonly string[]): boolean =>
    Option.exists(through(...predicates)(args), Arr.every(forbidden));
