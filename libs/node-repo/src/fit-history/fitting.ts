import { Array as Arr, Number as Num, Option, pipe } from "effect";

import { estimateTokens } from "#/tokens.ts";

import { isPinned, jsonOf } from "./calls.ts";
import type {
  CompactionState,
  FitOptions,
  FittedState,
  HistoryEntry,
  Message,
  ToolCall,
} from "./types.ts";

/**
 * Tokens added for the separator after each entry.
 * @hime5 node-repo.fitting.one
 */
const ONE = 1;

/**
 * Tokens of a dropped entry.
 * @hime5 node-repo.fitting.none
 */
const NONE = 0;

/** Estimates the tokens one history entry costs. */
export const entryTokens = (entry: HistoryEntry): number =>
  jsonOf(entry).pipe(
    Option.getOrElse(() => ""),
    estimateTokens,
  ) + ONE;

/** A history being shortened, with the tokens of each entry and the total. */
export interface Fitting {
  readonly history: readonly Option.Option<HistoryEntry>[];
  readonly perEntry: readonly number[];
  readonly tokens: number;
}

/**
 * What shortening a history needs: the messages, calls, options and the cost of everything else.
 */
export interface Plan {
  readonly messages: readonly Message[];
  readonly calls: readonly ToolCall[];
  readonly options: FitOptions;
  readonly stateOf: (history: readonly HistoryEntry[]) => CompactionState;
  readonly baseTokens: number;
  readonly byMessage: ReadonlyMap<number, readonly ToolCall[]>;
}

/** A way of shortening one entry: replace it, drop it, or leave it. */
export type Change = (entry: HistoryEntry) => Option.Option<Option.Option<HistoryEntry>>;

/** Measures a history before it is shortened. */
export const fittingOf = (plan: Plan, history: readonly HistoryEntry[]): Fitting => {
  const perEntry = pipe(history, Arr.map(entryTokens));
  return {
    history: pipe(history, Arr.map(Option.some)),
    perEntry,
    tokens: plan.baseTokens + Num.sumAll(perEntry),
  };
};

/** Lists the entries still in a history. */
export const kept = (fitting: Fitting): readonly HistoryEntry[] => Arr.getSomes(fitting.history);

/** Tells whether a history is within the token budget. */
export const fits = (plan: Plan, fitting: Fitting): boolean =>
  fitting.tokens <= plan.options.maxStateTokens;

/** Turns a history that fits into the final compaction state. */
export const fitted = (plan: Plan, fitting: Fitting, stage: string): FittedState => ({
  state: plan.stateOf(kept(fitting)),
  tokens: fitting.tokens,
  stage,
});

/** Tells whether an entry must stay whole. */
export const pinnedEntry = (plan: Plan, entry: HistoryEntry): boolean =>
  isPinned(entry.index, plan.messages.length, plan.options.preserveRecentMessages);

/** Orders entries for shortening, oldest unpinned first. */
const orderOf = (plan: Plan, fitting: Fitting): readonly number[] => {
  const present = pipe(
    fitting.history,
    Arr.flatMap((entry, index) =>
      pipe(
        entry,
        Option.map((value) => [index, pinnedEntry(plan, value)] as const),
        Option.toArray,
      ),
    ),
  );
  const loose = pipe(
    present,
    Arr.filter(([, pinned]) => !pinned),
  );
  const pinned = pipe(
    present,
    Arr.filter(([, isPinnedEntry]) => isPinnedEntry),
  );
  return pipe(
    [...loose, ...pinned],
    Arr.map(([index]) => index),
  );
};

/** One entry after a change, with its new token cost. */
interface Step {
  readonly index: number;
  readonly entry: Option.Option<HistoryEntry>;
  readonly tokens: number;
}

/** Applies a change to one entry, if it changes it. */
const stepOf =
  (fitting: Fitting, change: Change) =>
  (index: number): Option.Option<Step> =>
    pipe(
      Option.flatten(Option.fromUndefinedOr(fitting.history[index])),
      Option.flatMap(change),
      Option.map((entry) => ({
        index,
        entry,
        tokens: Option.match(entry, { onNone: () => NONE, onSome: entryTokens }),
      })),
    );

/** Applies the steps to a history and recounts its tokens. */
const applied = (fitting: Fitting, steps: readonly Step[]): Fitting => {
  const byIndex = new Map(
    pipe(
      steps,
      Arr.map((step) => [step.index, step] as const),
    ),
  );
  const pick = <Value>(index: number, value: Value, of: (step: Step) => Value): Value =>
    Option.match(Option.fromUndefinedOr(byIndex.get(index)), { onNone: () => value, onSome: of });
  const history = pipe(
    fitting.history,
    Arr.map((entry, index) => pick(index, entry, (step) => step.entry)),
  );
  const perEntry = pipe(
    fitting.perEntry,
    Arr.map((tokens, index) => pick(index, tokens, (step) => step.tokens)),
  );
  const delta = Num.sumAll(
    pipe(
      steps,
      Arr.map(
        (step) => step.tokens - Option.getOrElse(Arr.get(fitting.perEntry, step.index), () => NONE),
      ),
    ),
  );
  return { history, perEntry, tokens: fitting.tokens + delta };
};

/** Applies a change to entries in order until the history fits. */
export const staged = (
  plan: Plan,
  fitting: Fitting,
  change: Change,
): readonly [Fitting, boolean] => {
  const steps = pipe(
    orderOf(plan, fitting),
    Arr.flatMap((index) => Option.toArray(stepOf(fitting, change)(index))),
  );
  const totals = pipe(
    steps,
    Arr.scan(
      fitting.tokens,
      (tokens, step) =>
        tokens + step.tokens - Option.getOrElse(Arr.get(fitting.perEntry, step.index), () => NONE),
    ),
    Arr.drop(ONE),
  );
  return Option.match(
    Arr.findFirstIndex(totals, (tokens) => tokens <= plan.options.maxStateTokens),
    {
      onNone: () => [applied(fitting, steps), false] as const,
      onSome: (at) => [applied(fitting, Arr.take(steps, at + ONE)), true] as const,
    },
  );
};
