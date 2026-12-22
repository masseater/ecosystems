import { Array as Arr, Effect, Schema, pipe } from "effect";

import type { HistoryEntry, Limits, Message } from "./message.ts";
import { totalOf } from "./sized.ts";
import type { SizedEntry } from "./sized.ts";
import { stagesOf } from "./stages.ts";

/** @hime5 agent-effect-plugins.history-fit-history.fitted-history */
interface FittedHistory {
  readonly history: readonly HistoryEntry[];
  readonly tokens: number;
  readonly stage: string;
}

const taggedError = Schema.TaggedError;

class HistoryTooLarge extends taggedError<HistoryTooLarge, { readonly brand: unique symbol }>()(
  "HistoryTooLarge",
  { tokens: Schema.Finite, maxTokens: Schema.Finite },
) {}

export const fitHistory = (
  messages: readonly Message[],
  limits: Limits,
): Effect.Effect<FittedHistory, HistoryTooLarge> => {
  let entries: readonly SizedEntry[] = [];
  for (const [stage, shrink] of stagesOf(messages, limits)) {
    entries = shrink(entries);
    const tokens = totalOf(entries);
    if (tokens <= limits.maxTokens) {
      const history = pipe(
        entries,
        Arr.map(({ entry }) => entry),
      );
      return Effect.succeed({ history, tokens, stage });
    }
  }
  return Effect.fail(
    HistoryTooLarge.make({ tokens: totalOf(entries), maxTokens: limits.maxTokens }),
  );
};
