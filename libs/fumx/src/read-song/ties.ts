import { Array as Arr, Option, Record as Rec, pipe } from "effect";
import type { AstNode } from "langium";

import { problemAt, problemsOf } from "./problem.ts";
import type { Compiled, From, Problem } from "./problem.ts";

/**
 * Joins a tied event with its continuation, adding the lengths and keeping the release velocity of
 * the later one.
 */
export const joined = <Value extends Joinable>([head, tail]: readonly [Value, Value]): Value => ({
  ...head,
  length: head.length + tail.length,
  releaseVelocity: tail.releaseVelocity,
});

/** Event that a tie can lengthen. */
export interface Joinable {
  readonly length: number;
  readonly releaseVelocity: Option.Option<number>;
}

/** Placed event that may carry a tie to the event that starts where it ends. */
export interface Tieable {
  readonly track: string;
  readonly start: number;
  readonly item: { readonly length: number; readonly tie: Option.Option<AstNode> };
}

/** How events of one kind are matched, converted and joined when following ties. */
export interface Chaining<Placed extends Tieable, Value> {
  readonly identity: From<Placed, string>;
  readonly valueOf: From<Placed, Value>;
  readonly join: From<readonly [Value, Value], Value>;
}

/** Events with ties joined, together with ties that found no continuation. */
export interface Tied<Value> {
  readonly values: readonly Value[];
  readonly problems: readonly Problem[];
}

/** Identifies an event by what it plays and when, so a tie can find the event that continues it. */
const keyOf = (identity: string, start: number): string => `${identity}:${String(start)}`;

/** Key of the position where a placed event starts. */
const startKeyOf =
  <Placed extends Tieable>(identity: From<Placed, string>): From<Placed, string> =>
  (item) =>
    keyOf(identity(item), item.start);

/** Key of the position where a placed event ends, where a tied continuation must start. */
const endKeyOf =
  <Placed extends Tieable>(identity: From<Placed, string>): From<Placed, string> =>
  (item) =>
    keyOf(identity(item), item.start + item.item.length);

/**
 * Follows ties from each event to the event that continues it and joins every chain into one,
 * reporting ties with nothing to continue.
 */
export const tieChains =
  <Placed extends Tieable, Value>(
    chaining: Chaining<Placed, Value>,
  ): From<readonly Placed[], Tied<Value>> =>
  (placed) => {
    const endOf = endKeyOf(chaining.identity);
    const byStart = pipe(placed, Arr.groupBy(startKeyOf(chaining.identity)));
    const tiedByEnd = pipe(
      placed,
      Arr.filter((item) => Option.isSome(item.item.tie)),
      Arr.groupBy(endOf),
    );
    const successorOf: From<Placed, Option.Option<Placed>> = (item) =>
      pipe(
        item.item.tie,
        Option.flatMap(() => Rec.get(tiedByEnd, endOf(item))),
        Option.flatMap((sources) =>
          pipe(
            Rec.get(byStart, endOf(item)),
            Option.flatMap((candidates) => Arr.get(candidates, sources.indexOf(item))),
          ),
        ),
      );
    const consumed: ReadonlySet<Placed> = new Set(pipe(placed, Arr.map(successorOf), Arr.getSomes));
    const follow: From<Value, From<Placed, Compiled<Value>>> = (value) => (current) =>
      Option.match(current.item.tie, {
        onNone: () => ({ value, problems: [] }),
        onSome: (tie) =>
          Option.match(successorOf(current), {
            onNone: () => ({
              value,
              problems: [problemAt(tie)("tie")("tie の続きの音が次の小節の頭にありません")],
            }),
            onSome: (next) => follow(chaining.join([value, chaining.valueOf(next)]))(next),
          }),
      });
    const chains = pipe(
      placed,
      Arr.filter((item) => !consumed.has(item)),
      Arr.map((head) => follow(chaining.valueOf(head))(head)),
    );
    return {
      values: pipe(
        chains,
        Arr.map((chain) => chain.value),
      ),
      problems: problemsOf(chains),
    };
  };
