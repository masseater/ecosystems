import { Array as Arr, Option, Record as Rec, Schema, String as Str, pipe } from "effect";

import type { HistoryEntry, HistoryToolCall, Message, ToolCall } from "./types.ts";

/** @hime5 node-repo.fit-history-calls.first Index of the first message, which states the task and is always kept. */
const FIRST = 0;

/** @hime5 node-repo.fit-history-calls.one Room left for the ellipsis when a text is cut. */
const ONE = 1;

/** @hime5 node-repo.fit-history-calls.ellipsis Marks where a text was cut. */
const ELLIPSIS = "…";

/** @hime5 node-repo.fit-history-calls.value-chars Longest a single input value of a compacted tool call may be. */
const VALUE_CHARS = 200;

/** @hime5 node-repo.fit-history-calls.compact-input-chars Longest the inputs of a one-line tool call may be. */
const COMPACT_INPUT_CHARS = 60;

/** @hime5 node-repo.fit-history-calls.spaces Finds runs of whitespace, collapsed to one space in one-line calls. */
const SPACES = /\s+/gu;

const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

export const jsonOf = (value: unknown): Option.Option<string> => encodeJson(value);

export const truncate = (text: string, limit: number): string => {
  if (Str.length(text) <= limit) {
    return text;
  }
  return `${Str.slice(FIRST, Math.max(FIRST, limit - ONE))(text)}${ELLIPSIS}`;
};

export const isPinned = (index: number, total: number, preserveRecentMessages: number): boolean =>
  index === FIRST || index >= total - preserveRecentMessages;

interface Found {
  readonly index: number;
  readonly chars: number;
  readonly isError: boolean;
}

const resultsOf = (messages: readonly Message[]): ReadonlyMap<string, Found> =>
  new Map(
    pipe(
      messages,
      Arr.flatMap((message, index) =>
        pipe(
          message.toolResults,
          Arr.map(
            (result) =>
              [
                result.tool_use_id,
                { index, chars: Str.length(result.text), isError: result.isError },
              ] as const,
          ),
        ),
      ),
    ),
  );

export const collectToolCalls = (
  messages: readonly Message[],
  preserveRecentMessages: number,
): readonly ToolCall[] => {
  const results = resultsOf(messages);
  const pinned = (index: number): boolean =>
    isPinned(index, messages.length, preserveRecentMessages);
  return pipe(
    messages,
    Arr.flatMap((message, callIndex) =>
      pipe(
        message.toolUses,
        Arr.flatMap((tool) =>
          pipe(
            Option.fromUndefinedOr(results.get(tool.tool_use_id)),
            Option.map((found) => ({ tool, callIndex, found })),
            Option.toArray,
          ),
        ),
      ),
    ),
    Arr.map(({ tool, callIndex, found }, index) => ({
      id: `t${String(index + ONE)}`,
      tool_use_id: tool.tool_use_id,
      tool: tool.tool,
      input: tool.input,
      callIndex,
      resultIndex: found.index,
      resultChars: found.chars,
      isError: found.isError,
      pinned: pinned(callIndex) || pinned(found.index),
    })),
  );
};

export const inputText = (input: Readonly<Record<string, unknown>>, limit: number): string =>
  truncate(
    Option.getOrElse(jsonOf(input), () => "[unserializable input]"),
    limit,
  );

const outcomeOf = (call: ToolCall): string => {
  if (call.isError) {
    return "error";
  }
  return "ok";
};

const resultNote = (call: ToolCall): string =>
  `${outcomeOf(call)}, ${String(call.resultChars)} chars (omitted)`;

const valueText = ([key, value]: readonly [string, unknown]): string => {
  const text = pipe(
    Option.liftPredicate(value, (raw): raw is string => typeof raw === "string"),
    Option.getOrElse(() => inputText({ [key]: value }, VALUE_CHARS)),
  );
  return `${key}=${Str.replaceAll(SPACES, " ")(text)}`;
};

export const compactCall = (call: ToolCall): string => {
  const input = pipe(Rec.toEntries(call.input), Arr.map(valueText), Arr.join(" "));
  return `${call.id} ${call.tool} ${truncate(input, COMPACT_INPUT_CHARS)} → ${outcomeOf(call)} ${String(call.resultChars)}ch`;
};

export const callsByMessage = (
  calls: readonly ToolCall[],
): ReadonlyMap<number, readonly ToolCall[]> =>
  new Map(
    pipe(
      calls,
      Arr.groupBy((call) => String(call.callIndex)),
      Rec.toEntries,
      Arr.map(([index, own]) => [Number(index), own] as const),
    ),
  );

const historyCallOf =
  (inputChars: number) =>
  (call: ToolCall): HistoryToolCall => ({
    id: call.id,
    tool: call.tool,
    input: inputText(call.input, inputChars),
    result: resultNote(call),
  });

export const historyEntries = (
  messages: readonly Message[],
  calls: readonly ToolCall[],
  inputChars: number,
): readonly HistoryEntry[] => {
  const byMessage = callsByMessage(calls);
  return pipe(
    messages,
    Arr.flatMap((message, index): readonly HistoryEntry[] => {
      const own = Option.getOrElse(Option.fromUndefinedOr(byMessage.get(index)), () => []);
      const toolCalls = pipe(own, Arr.map(historyCallOf(inputChars)));
      const entry = { index, role: message.role, text: message.text };
      if (Arr.isReadonlyArrayNonEmpty(toolCalls)) {
        return [{ ...entry, tool_calls: toolCalls }];
      }
      if (Str.isEmpty(Str.trim(message.text))) {
        return [];
      }
      return [entry];
    }),
  );
};
