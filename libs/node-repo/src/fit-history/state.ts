import {
  Array as Arr,
  Effect,
  Option,
  Predicate,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { estimateTokens } from "#/tokens.ts";

import { callsByMessage, compactCall, historyEntries, jsonOf, truncate } from "./calls.ts";
import { fits, fitted, fittingOf, kept, pinnedEntry, staged } from "./fitting.ts";
import type { Change, Fitting, Plan } from "./fitting.ts";
import type {
  CompactionState,
  FitOptions,
  FittedState,
  HistoryEntry,
  HistoryToolCall,
  Message,
  ToolCall,
} from "./types.ts";

/**
 * Tells the model what the compaction history is and what its questions decide.
 * @hime5 node-repo.fit-history-state.context
 */
export const STATE_CONTEXT =
  "A coding assistant conversation is being compacted to free context. `history` is the whole conversation so far, oldest first; tool outputs are replaced by a short `result` note and long texts may be abridged. Each question asks whether one tool call, or the full output of that call, still needs to stay in the history verbatim. Whatever is not kept is deleted permanently, but the assistant can always re-run a tool or re-read a file.";

/** Base for the error raised when a history cannot fit the budget. */
const taggedError = Schema.TaggedError;

export class HistoryTooLarge extends taggedError<
  HistoryTooLarge,
  { readonly brand: unique symbol }
>()("HistoryTooLarge", { reason: Schema.String }) {}

/**
 * Longest the inputs of a tool call may be before any shortening.
 * @hime5 node-repo.fit-history-state.full-input-chars
 */
const FULL_INPUT_CHARS = 1000;

/**
 * Length tool inputs are cut to in the first shortening stage.
 * @hime5 node-repo.fit-history-state.short-input-chars
 */
const SHORT_INPUT_CHARS = 200;

/**
 * Length tool inputs are cut to in the second shortening stage.
 * @hime5 node-repo.fit-history-state.shortest-input-chars
 */
const SHORTEST_INPUT_CHARS = 60;

/**
 * Lengths tool inputs are cut to, one stage after another.
 * @hime5 node-repo.fit-history-state.shorter-input-chars
 */
const SHORTER_INPUT_CHARS = [SHORT_INPUT_CHARS, SHORTEST_INPUT_CHARS] as const;

/**
 * Characters kept from the start of an abridged message.
 * @hime5 node-repo.fit-history-state.text-head
 */
const TEXT_HEAD = 400;

/**
 * Characters kept from the end of an abridged message.
 * @hime5 node-repo.fit-history-state.text-tail
 */
const TEXT_TAIL = 150;

/**
 * Abridging must save at least this much to be worth the marker it adds.
 * @hime5 node-repo.fit-history-state.abridge-margin
 */
const ABRIDGE_MARGIN = 40;

/**
 * How many recent requests of the person make up the goal.
 * @hime5 node-repo.fit-history-state.recent-goals
 */
const RECENT_GOALS = 3;

/**
 * Longest the goal may be.
 * @hime5 node-repo.fit-history-state.goal-chars
 */
const GOAL_CHARS = 500;

/**
 * A run of a single entry needs no merging.
 * @hime5 node-repo.fit-history-state.one
 */
const ONE = 1;

/** Keeps the start and end of a long text and notes how much was left out. */
const abridge = (text: string): string => {
  const omitted = Str.length(text) - TEXT_HEAD - TEXT_TAIL;
  return `${Str.takeLeft(TEXT_HEAD)(text)}\n[… ${String(omitted)} chars omitted …]\n${Str.takeRight(TEXT_TAIL)(text)}`;
};

/** Derives the goal from the person's most recent requests. */
export const goalFromMessages = (messages: readonly Message[]): string =>
  pipe(
    messages,
    Arr.filter(
      (message) =>
        message.role === "user" &&
        Str.isNonEmpty(Str.trim(message.text)) &&
        Arr.isReadonlyArrayEmpty(message.toolResults),
    ),
    Arr.takeRight(RECENT_GOALS),
    Arr.map((message) => truncate(message.text, GOAL_CHARS)),
    Arr.join("\n"),
  );

/** Abridges a long message text. */
const abridgeText: Change = (entry: HistoryEntry) =>
  Option.liftPredicate(
    Option.some({ ...entry, text: abridge(entry.text) }),
    () => Str.length(entry.text) > TEXT_HEAD + TEXT_TAIL + ABRIDGE_MARGIN,
  );

/** Replaces an old message text with a note of its length. */
const collapseText =
  (plan: Plan): Change =>
  (entry: HistoryEntry) => {
    const original = pipe(
      Arr.get(plan.messages, entry.index),
      Option.map((message) => Str.length(message.text)),
      Option.getOrElse(() => Str.length(entry.text)),
    );
    return Option.liftPredicate(
      Option.some({ ...entry, text: `[… ${String(original)} chars omitted …]` }),
      () => !pinnedEntry(plan, entry) && Str.isNonEmpty(entry.text),
    );
  };

/** Writes the tool calls of an old message as one line each. */
const compactCalls =
  (plan: Plan): Change =>
  (entry: HistoryEntry) =>
    pipe(
      Option.fromUndefinedOr(plan.byMessage.get(entry.index)),
      Option.filter(() => !pinnedEntry(plan, entry)),
      Option.map((own) => Option.some({ ...entry, tool_calls: pipe(own, Arr.map(compactCall)) })),
    );

/** Drops an old message that made no tool calls. */
const leaveOut =
  (plan: Plan): Change =>
  (entry: HistoryEntry) =>
    Option.liftPredicate(
      Option.none<HistoryEntry>(),
      () => !pinnedEntry(plan, entry) && Predicate.isUndefined(entry.tool_calls),
    );

/** Lists the tool calls of a history entry. */
const callsOf = (entry: HistoryEntry): readonly (HistoryToolCall | string)[] =>
  Option.getOrElse(Option.fromUndefinedOr(entry.tool_calls), () => []);

/** Lists the tool calls of an entry that are already one line each. */
const stringCalls = (entry: HistoryEntry): readonly string[] =>
  pipe(callsOf(entry), Arr.filter(Predicate.isString));

/** Tells whether an entry holds only one-line tool calls and can merge with its neighbors. */
const foldable = (plan: Plan, entry: HistoryEntry): boolean =>
  !pinnedEntry(plan, entry) &&
  Str.isEmpty(entry.text) &&
  pipe(Arr.head(callsOf(entry)), Option.exists(Predicate.isString));

/** Merges a run of entries that hold only one-line tool calls into one. */
const mergedRun = (group: Arr.NonEmptyReadonlyArray<HistoryEntry>): HistoryEntry => {
  const first = Arr.headNonEmpty(group);
  if (group.length === ONE) {
    return first;
  }
  return { ...first, tool_calls: pipe(group, Arr.flatMap(stringCalls)) };
};

/** Merges every run of entries that hold only one-line tool calls. */
const mergeRuns = (plan: Plan, history: readonly HistoryEntry[]): readonly HistoryEntry[] => {
  if (!Arr.isReadonlyArrayNonEmpty(history)) {
    return [];
  }
  return pipe(
    Arr.groupWith(
      history,
      (left, right) => foldable(plan, left) && foldable(plan, right) && left.role === right.role,
    ),
    Arr.map(mergedRun),
  );
};

/** A shortened history and whether it now fits. */
type Staged = readonly [Fitting, boolean];

/** One way of shortening a history, by name. */
type Stage = readonly [string, (fitting: Fitting) => Staged];

/** Rebuilds the history with tool inputs cut to a length. */
const rebuilt = (plan: Plan, inputChars: number) => (): readonly [Fitting, boolean] => {
  const fitting = fittingOf(plan, historyEntries(plan.messages, plan.calls, inputChars));
  return [fitting, fits(plan, fitting)];
};

/** Lists the ways of shortening a history, from the least to the most lossy. */
const stagesOf = (plan: Plan): readonly Stage[] => [
  ...pipe(
    SHORTER_INPUT_CHARS,
    Arr.map((limit): Stage => [`inputs<=${String(limit)}`, rebuilt(plan, limit)]),
  ),
  ["texts abridged", (fitting): Staged => staged(plan, fitting, abridgeText)],
  ["old messages collapsed", (fitting): Staged => staged(plan, fitting, collapseText(plan))],
  ["old calls compacted", (fitting): Staged => staged(plan, fitting, compactCalls(plan))],
  ["old messages left out", (fitting): Staged => staged(plan, fitting, leaveOut(plan))],
  [
    "old calls merged",
    (fitting): Staged => {
      const merged = fittingOf(plan, mergeRuns(plan, kept(fitting)));
      return [merged, fits(plan, merged)];
    },
  ],
];

/** Applies shortening stages in turn until the history fits. */
const throughStages = (
  plan: Plan,
  fitting: Fitting,
  stages: readonly Stage[],
): Result.Result<FittedState, Fitting> =>
  Option.match(Arr.head(stages), {
    onNone: () => Result.fail(fitting),
    onSome: ([name, run]) => {
      const [next, done] = run(fitting);
      if (done) {
        return Result.succeed(fitted(plan, next, name));
      }
      return throughStages(plan, next, Arr.drop(stages, ONE));
    },
  });

/** Writes a value as JSON text, or nothing when it cannot be written. */
const jsonText = (value: unknown): string => Option.getOrElse(jsonOf(value), () => "");

/** Gathers what every shortening stage needs. */
const planOf = (
  messages: readonly Message[],
  calls: readonly ToolCall[],
  options: FitOptions,
): Plan => {
  const goal = pipe(
    Option.liftPredicate(options.goal, Str.isNonEmpty),
    Option.getOrElse(() => goalFromMessages(messages)),
  );
  const stateOf = (history: readonly HistoryEntry[]): CompactionState => ({
    context: STATE_CONTEXT,
    goal,
    history,
  });
  return {
    messages,
    calls,
    options,
    stateOf,
    baseTokens: estimateTokens(jsonText(stateOf([]))),
    byMessage: callsByMessage(calls),
  };
};

/** Builds the compaction state and shortens it until it fits the token budget. */
export const fitState = (
  messages: readonly Message[],
  calls: readonly ToolCall[],
  options: FitOptions,
): Effect.Effect<FittedState, HistoryTooLarge> => {
  const plan = planOf(messages, calls, options);
  const full = fittingOf(plan, historyEntries(messages, calls, FULL_INPUT_CHARS));
  if (fits(plan, full)) {
    return Effect.succeed(fitted(plan, full, "full"));
  }
  return Result.match(throughStages(plan, full, stagesOf(plan)), {
    onSuccess: Effect.succeed,
    onFailure: (last) =>
      Effect.fail(
        HistoryTooLarge.make({
          reason: `history too large for Jev (~${String(last.tokens)} tokens after truncation, limit ${String(options.maxStateTokens)})`,
        }),
      ),
  });
};
