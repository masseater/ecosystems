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

/** @hime5 node-repo.fit-history-state.context Tells the model what the compaction history is and what its questions decide. */
export const STATE_CONTEXT =
  "A coding assistant conversation is being compacted to free context. `history` is the whole conversation so far, oldest first; tool outputs are replaced by a short `result` note and long texts may be abridged. Each question asks whether one tool call, or the full output of that call, still needs to stay in the history verbatim. Whatever is not kept is deleted permanently, but the assistant can always re-run a tool or re-read a file.";

const taggedError = Schema.TaggedError;

export class HistoryTooLarge extends taggedError<
  HistoryTooLarge,
  { readonly brand: unique symbol }
>()("HistoryTooLarge", { reason: Schema.String }) {}

/** @hime5 node-repo.fit-history-state.full-input-chars Longest the inputs of a tool call may be before any shortening. */
const FULL_INPUT_CHARS = 1000;

/** @hime5 node-repo.fit-history-state.short-input-chars Length tool inputs are cut to in the first shortening stage. */
const SHORT_INPUT_CHARS = 200;

/** @hime5 node-repo.fit-history-state.shortest-input-chars Length tool inputs are cut to in the second shortening stage. */
const SHORTEST_INPUT_CHARS = 60;

/** @hime5 node-repo.fit-history-state.shorter-input-chars Lengths tool inputs are cut to, one stage after another. */
const SHORTER_INPUT_CHARS = [SHORT_INPUT_CHARS, SHORTEST_INPUT_CHARS] as const;

/** @hime5 node-repo.fit-history-state.text-head Characters kept from the start of an abridged message. */
const TEXT_HEAD = 400;

/** @hime5 node-repo.fit-history-state.text-tail Characters kept from the end of an abridged message. */
const TEXT_TAIL = 150;

/** @hime5 node-repo.fit-history-state.abridge-margin Abridging must save at least this much to be worth the marker it adds. */
const ABRIDGE_MARGIN = 40;

/** @hime5 node-repo.fit-history-state.recent-goals How many recent requests of the person make up the goal. */
const RECENT_GOALS = 3;

/** @hime5 node-repo.fit-history-state.goal-chars Longest the goal may be. */
const GOAL_CHARS = 500;

/** @hime5 node-repo.fit-history-state.one A run of a single entry needs no merging. */
const ONE = 1;

const abridge = (text: string): string => {
  const omitted = Str.length(text) - TEXT_HEAD - TEXT_TAIL;
  return `${Str.takeLeft(TEXT_HEAD)(text)}\n[… ${String(omitted)} chars omitted …]\n${Str.takeRight(TEXT_TAIL)(text)}`;
};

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

const abridgeText: Change = (entry: HistoryEntry) =>
  Option.liftPredicate(
    Option.some({ ...entry, text: abridge(entry.text) }),
    () => Str.length(entry.text) > TEXT_HEAD + TEXT_TAIL + ABRIDGE_MARGIN,
  );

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

const compactCalls =
  (plan: Plan): Change =>
  (entry: HistoryEntry) =>
    pipe(
      Option.fromUndefinedOr(plan.byMessage.get(entry.index)),
      Option.filter(() => !pinnedEntry(plan, entry)),
      Option.map((own) => Option.some({ ...entry, tool_calls: pipe(own, Arr.map(compactCall)) })),
    );

const leaveOut =
  (plan: Plan): Change =>
  (entry: HistoryEntry) =>
    Option.liftPredicate(
      Option.none<HistoryEntry>(),
      () => !pinnedEntry(plan, entry) && Predicate.isUndefined(entry.tool_calls),
    );

const callsOf = (entry: HistoryEntry): readonly (HistoryToolCall | string)[] =>
  Option.getOrElse(Option.fromUndefinedOr(entry.tool_calls), () => []);

const stringCalls = (entry: HistoryEntry): readonly string[] =>
  pipe(callsOf(entry), Arr.filter(Predicate.isString));

const foldable = (plan: Plan, entry: HistoryEntry): boolean =>
  !pinnedEntry(plan, entry) &&
  Str.isEmpty(entry.text) &&
  pipe(Arr.head(callsOf(entry)), Option.exists(Predicate.isString));

const mergedRun = (group: Arr.NonEmptyReadonlyArray<HistoryEntry>): HistoryEntry => {
  const first = Arr.headNonEmpty(group);
  if (group.length === ONE) {
    return first;
  }
  return { ...first, tool_calls: pipe(group, Arr.flatMap(stringCalls)) };
};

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

type Staged = readonly [Fitting, boolean];

type Stage = readonly [string, (fitting: Fitting) => Staged];

const rebuilt = (plan: Plan, inputChars: number) => (): readonly [Fitting, boolean] => {
  const fitting = fittingOf(plan, historyEntries(plan.messages, plan.calls, inputChars));
  return [fitting, fits(plan, fitting)];
};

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

const jsonText = (value: unknown): string => Option.getOrElse(jsonOf(value), () => "");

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
