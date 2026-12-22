import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { FinishedCall, Message } from "./message.ts";

/** @hime5 agent-effect-plugins.history-calls.first */
const FIRST = 0;

/** @hime5 agent-effect-plugins.history-calls.one */
const ONE = 1;

/** @hime5 agent-effect-plugins.history-calls.finish */
interface Finish {
  readonly resultIndex: number;
  readonly resultChars: number;
  readonly isError: boolean;
}

/**
 * @internal
 */
export const isPinned =
  (messages: readonly Message[], recent: number) =>
  (index: number): boolean =>
    index === FIRST || index >= messages.length - recent;

const finishesIn = (messages: readonly Message[]): ReadonlyMap<string, Finish> =>
  new Map(
    pipe(
      messages,
      Arr.flatMap(({ toolResults = [] }, resultIndex) =>
        pipe(
          toolResults,
          Arr.map(
            ({ tool_use_id, text, isError }) =>
              [tool_use_id, { resultIndex, resultChars: Str.length(text), isError }] as const,
          ),
        ),
      ),
    ),
  );

export const finishedCalls = (
  messages: readonly Message[],
  recent: number,
): readonly FinishedCall[] => {
  const finishes = finishesIn(messages);
  const pinned = isPinned(messages, recent);
  return pipe(
    messages,
    Arr.flatMap(({ toolUses }, callIndex) =>
      pipe(
        toolUses,
        Arr.flatMap((use) =>
          pipe(
            Option.fromUndefinedOr(finishes.get(use.tool_use_id)),
            Option.map((finish) => ({ use, callIndex, finish })),
            Option.toArray,
          ),
        ),
      ),
    ),
    Arr.map(({ use, callIndex, finish }, index) => ({
      id: `t${String(index + ONE)}`,
      tool_use_id: use.tool_use_id,
      tool: use.tool,
      input: use.input,
      callIndex,
      resultIndex: finish.resultIndex,
      resultChars: finish.resultChars,
      isError: finish.isError,
      pinned: pinned(callIndex) || pinned(finish.resultIndex),
    })),
  );
};
