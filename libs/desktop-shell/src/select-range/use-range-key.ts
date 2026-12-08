import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Option, String as Str } from "effect";
import { useEffect } from "react";

import { ignoredKey } from "#/keys.ts";
import type { Player } from "#/player.ts";
import { anchorAtom, rangeAtom, spanOf } from "#/select-range/range.ts";

/**
 * Keyboard key that marks the start and then the end of a selection.
 * @hime5 desktop-shell.use-range-key.key
 */
const KEY = "m";

/**
 * Lets the person press a key once to start a selection at the playback time and again to close it.
 */
export const useRangeKey = (player: Option.Option<Player>): void => {
  const anchor = useAtomValue(anchorAtom);
  const setAnchor = useAtomSet(anchorAtom);
  const setRange = useAtomSet(rangeAtom);
  useEffect(() => {
    const mark = (now: number): void => {
      Option.match(anchor, {
        onNone: () => {
          setAnchor(Option.some(now));
          setRange(Option.some({ from: now, to: now }));
        },
        onSome: (start) => {
          setAnchor(Option.none());
          setRange(Option.some(spanOf([start, now])));
        },
      });
    };
    const onKey = (event: KeyboardEvent): void => {
      if (Str.toLowerCase(event.key) !== KEY || ignoredKey(event)) {
        return;
      }
      if (Option.isSome(player)) {
        mark(player.value.time().current);
      }
    };
    globalThis.addEventListener("keydown", onKey);
    return (): void => {
      globalThis.removeEventListener("keydown", onKey);
    };
  }, [player, anchor, setAnchor, setRange]);
};
