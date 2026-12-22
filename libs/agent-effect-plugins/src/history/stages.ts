import { Array as Arr, Option, Predicate, String as Str, pipe } from "effect";

import { finishedCalls, isPinned } from "./calls.ts";
import type { FinishedCall, HistoryEntry, Limits, Message, NotedCall } from "./message.ts";
import { lineOf, noted } from "./notes.ts";
import { shrunk, sized } from "./sized.ts";
import type { Change, SizedEntry } from "./sized.ts";

/** @hime5 agent-effect-plugins.history-stages.full-input-chars */
const FULL_INPUT_CHARS = 1000;

/** @hime5 agent-effect-plugins.history-stages.short-input-chars */
const SHORT_INPUT_CHARS = 200;

/** @hime5 agent-effect-plugins.history-stages.shortest-input-chars */
const SHORTEST_INPUT_CHARS = 60;

/** @hime5 agent-effect-plugins.history-stages.text-head */
const TEXT_HEAD = 400;

/** @hime5 agent-effect-plugins.history-stages.text-tail */
const TEXT_TAIL = 150;

/** @hime5 agent-effect-plugins.history-stages.abridge-margin */
const ABRIDGE_MARGIN = 40;

/** @hime5 agent-effect-plugins.history-stages.one */
const ONE = 1;

/** @hime5 agent-effect-plugins.history-stages.conversation */
interface Conversation {
  readonly messages: readonly Message[];
  readonly maxTokens: number;
  readonly pinned: (index: number) => boolean;
  readonly callsAt: (index: number) => readonly FinishedCall[];
}

/** @hime5 agent-effect-plugins.history-stages.shrink */
type Shrink = (entries: readonly SizedEntry[]) => readonly SizedEntry[];

/** @hime5 agent-effect-plugins.history-stages.stage */
export type Stage = readonly [name: string, shrink: Shrink];

const omission = (chars: number): string => `[… ${String(chars)} chars omitted …]`;

const written =
  ({ messages, callsAt }: Conversation, inputChars: number): Shrink =>
  () =>
    pipe(
      messages,
      Arr.flatMap(({ role, text }, index): readonly HistoryEntry[] => {
        const calls = pipe(callsAt(index), Arr.map(noted(inputChars)));
        if (Arr.isReadonlyArrayNonEmpty(calls)) {
          return [{ index, role, text, tool_calls: calls }];
        }
        if (Str.isEmpty(Str.trim(text))) {
          return [];
        }
        return [{ index, role, text }];
      }),
      Arr.map(sized),
    );

const changed =
  ({ maxTokens, pinned }: Conversation, change: Change): Shrink =>
  (entries) =>
    shrunk(entries, { change, maxTokens, pinned });

const abridged: Change = (entry) => {
  const omitted = Str.length(entry.text) - TEXT_HEAD - TEXT_TAIL;
  const text = `${Str.takeLeft(TEXT_HEAD)(entry.text)}\n${omission(omitted)}\n${Str.takeRight(TEXT_TAIL)(entry.text)}`;
  return Option.liftPredicate([{ ...entry, text }], () => omitted > ABRIDGE_MARGIN);
};

const collapsed =
  ({ messages, pinned }: Conversation): Change =>
  (entry) =>
    pipe(
      Arr.get(messages, entry.index),
      Option.filter(() => !pinned(entry.index) && Str.isNonEmpty(entry.text)),
      Option.map(({ text }) => [{ ...entry, text: omission(Str.length(text)) }]),
    );

const inLines =
  ({ callsAt, pinned }: Conversation): Change =>
  (entry) =>
    pipe(
      callsAt(entry.index),
      Option.liftPredicate((calls) => !pinned(entry.index) && Arr.isReadonlyArrayNonEmpty(calls)),
      Option.map((calls) => [{ ...entry, tool_calls: pipe(calls, Arr.map(lineOf)) }]),
    );

const leftOut =
  ({ pinned }: Conversation): Change =>
  (entry) =>
    Option.liftPredicate(
      Arr.empty<HistoryEntry>(),
      () => !pinned(entry.index) && Predicate.isUndefined(entry.tool_calls),
    );

const linesIn = ({ tool_calls: calls = [] }: HistoryEntry): readonly string[] =>
  pipe<readonly (NotedCall | string)[], readonly string[]>(calls, Arr.filter(Predicate.isString));

const mergedRun = (run: Arr.NonEmptyReadonlyArray<SizedEntry>): SizedEntry => {
  const first = Arr.headNonEmpty(run);
  if (run.length === ONE) {
    return first;
  }
  const lines = pipe(
    run,
    Arr.flatMap(({ entry }) => linesIn(entry)),
  );
  return sized({ ...first.entry, tool_calls: lines });
};

const merged = ({ pinned }: Conversation): Shrink => {
  const foldable = ({ entry }: SizedEntry): boolean =>
    !pinned(entry.index) && Str.isEmpty(entry.text) && Arr.isReadonlyArrayNonEmpty(linesIn(entry));
  return (entries) =>
    pipe(
      Option.liftPredicate(entries, Arr.isReadonlyArrayNonEmpty),
      Option.map((present) =>
        Arr.groupWith(
          present,
          (left, right) =>
            foldable(left) && foldable(right) && left.entry.role === right.entry.role,
        ),
      ),
      Option.match({ onNone: () => [], onSome: Arr.map(mergedRun) }),
    );
};

const conversationOf = (
  messages: readonly Message[],
  { maxTokens, recent }: Limits,
): Conversation => {
  const byMessage = Arr.groupBy(finishedCalls(messages, recent), ({ callIndex }) =>
    String(callIndex),
  );
  return {
    messages,
    maxTokens,
    pinned: isPinned(messages, recent),
    callsAt: (index) => byMessage[String(index)] ?? [],
  };
};

export const stagesOf = (messages: readonly Message[], limits: Limits): readonly Stage[] => {
  const conversation = conversationOf(messages, limits);
  return [
    ["full", written(conversation, FULL_INPUT_CHARS)],
    [`inputs<=${String(SHORT_INPUT_CHARS)}`, written(conversation, SHORT_INPUT_CHARS)],
    [`inputs<=${String(SHORTEST_INPUT_CHARS)}`, written(conversation, SHORTEST_INPUT_CHARS)],
    ["texts abridged", changed(conversation, abridged)],
    ["old messages collapsed", changed(conversation, collapsed(conversation))],
    ["old calls compacted", changed(conversation, inLines(conversation))],
    ["old messages left out", changed(conversation, leftOut(conversation))],
    ["old calls merged", merged(conversation)],
  ];
};
