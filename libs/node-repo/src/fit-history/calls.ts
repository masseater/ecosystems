import { Array as Arr, Option, Record as Rec, Schema, String as Str, pipe } from "effect";

import type { HistoryEntry, HistoryToolCall, Message, ToolCall } from "./types.ts";

/**
 * Index of the first message, which states the task and is always kept.
 * @hime5 node-repo.fit-history-calls.first
 */
const FIRST = 0;

/**
 * Room left for the ellipsis when a text is cut.
 * @hime5 node-repo.fit-history-calls.one
 */
const ONE = 1;

/**
 * Marks where a text was cut.
 * @hime5 node-repo.fit-history-calls.ellipsis
 */
const ELLIPSIS = "…";

/**
 * Longest a single input value of a compacted tool call may be.
 * @hime5 node-repo.fit-history-calls.value-chars
 */
const VALUE_CHARS = 200;

/**
 * Longest the inputs of a one-line tool call may be.
 * @hime5 node-repo.fit-history-calls.compact-input-chars
 */
const COMPACT_INPUT_CHARS = 60;

/**
 * Finds runs of whitespace, collapsed to one space in one-line calls.
 * @hime5 node-repo.fit-history-calls.spaces
 */
const SPACES = /\s+/gu;

/** Writes a value as JSON text. */
const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

/** Writes a value as JSON text, if it can be written. */
export const jsonOf = (value: unknown): Option.Option<string> => encodeJson(value);

/** Cuts a text to a length, marking the cut. */
export const truncate = (text: string, limit: number): string => {
  if (Str.length(text) <= limit) {
    return text;
  }
  return `${Str.slice(FIRST, Math.max(FIRST, limit - ONE))(text)}${ELLIPSIS}`;
};

/** Tells whether a message must stay whole: the first one or one of the most recent. */
export const isPinned = (index: number, total: number, preserveRecentMessages: number): boolean =>
  index === FIRST || index >= total - preserveRecentMessages;

/** Where a tool result sits, how long it is and whether it failed. */
interface Found {
  readonly index: number;
  readonly chars: number;
  readonly isError: boolean;
}

/** Finds the result of every tool call by its id. */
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

/** Pairs every tool call with its result, numbered so the model can refer to each one. */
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

/** Writes the inputs of a tool call as JSON, cut to a length. */
export const inputText = (input: Readonly<Record<string, unknown>>, limit: number): string =>
  truncate(
    Option.getOrElse(jsonOf(input), () => "[unserializable input]"),
    limit,
  );

/** Tells whether a tool call failed or worked. */
const outcomeOf = (call: ToolCall): string => {
  if (call.isError) {
    return "error";
  }
  return "ok";
};

/** Stands in for a dropped tool result with its outcome and size. */
const resultNote = (call: ToolCall): string =>
  `${outcomeOf(call)}, ${String(call.resultChars)} chars (omitted)`;

/** Writes one input of a tool call as a short key and value. */
const valueText = ([key, value]: readonly [string, unknown]): string => {
  const text = pipe(
    Option.liftPredicate(value, (raw): raw is string => typeof raw === "string"),
    Option.getOrElse(() => inputText({ [key]: value }, VALUE_CHARS)),
  );
  return `${key}=${Str.replaceAll(SPACES, " ")(text)}`;
};

/** Writes a tool call as one line with its id, tool, inputs and outcome. */
export const compactCall = (call: ToolCall): string => {
  const input = pipe(Rec.toEntries(call.input), Arr.map(valueText), Arr.join(" "));
  return `${call.id} ${call.tool} ${truncate(input, COMPACT_INPUT_CHARS)} → ${outcomeOf(call)} ${String(call.resultChars)}ch`;
};

/** Groups tool calls by the message that made them. */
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

/** Writes a tool call for the history with its inputs cut to a length. */
const historyCallOf =
  (inputChars: number) =>
  (call: ToolCall): HistoryToolCall => ({
    id: call.id,
    tool: call.tool,
    input: inputText(call.input, inputChars),
    result: resultNote(call),
  });

/** Builds the history of a conversation with tool results replaced by notes. */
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
