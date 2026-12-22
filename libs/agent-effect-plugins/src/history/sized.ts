import { toJson } from "@r_masseater/quinvaro";
import { Array as Arr, Boolean as Bool, Number as Num, Option, pipe } from "effect";

import type { HistoryEntry } from "./message.ts";
import { estimateTokens } from "./tokens.ts";

/** @hime5 agent-effect-plugins.history-sized.separator-tokens */
const SEPARATOR_TOKENS = 1;

/** @hime5 agent-effect-plugins.history-sized.sized-entry */
export interface SizedEntry {
  readonly entry: HistoryEntry;
  readonly tokens: number;
}

/** @hime5 agent-effect-plugins.history-sized.change */
export type Change = (entry: HistoryEntry) => Option.Option<readonly HistoryEntry[]>;

/** @hime5 agent-effect-plugins.history-sized.shrinking */
interface Shrinking {
  readonly change: Change;
  readonly maxTokens: number;
  readonly pinned: (index: number) => boolean;
}

export const sized = (entry: HistoryEntry): SizedEntry => ({
  entry,
  tokens: estimateTokens(toJson(entry)) + SEPARATOR_TOKENS,
});

export const totalOf = (entries: readonly SizedEntry[]): number =>
  Num.sumAll(
    pipe(
      entries,
      Arr.map(({ tokens }) => tokens),
    ),
  );

export const shrunk = (
  entries: readonly SizedEntry[],
  { change, maxTokens, pinned }: Shrinking,
): readonly SizedEntry[] => {
  const [, changed] = pipe(
    entries,
    Arr.sortWith(({ entry }) => pinned(entry.index), Bool.Order),
    Arr.mapAccum(totalOf(entries), (total, own): [number, readonly SizedEntry[]] => {
      if (total <= maxTokens) {
        return [total, [own]];
      }
      const next = Option.match(change(own.entry), {
        onNone: () => [own],
        onSome: Arr.map(sized),
      });
      return [total - own.tokens + totalOf(next), next];
    }),
  );
  return pipe(
    Arr.flatten(changed),
    Arr.sortWith(({ entry }) => entry.index, Num.Order),
  );
};
