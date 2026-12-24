import { useAtom } from "@effect/atom-react";
import { Option, String as Str } from "effect";
import { useEffect } from "react";

import { ignoredKey } from "#/keys.ts";
import type { Player } from "#/player.ts";
import { anchorAtom, marked, rangeAtom } from "#/select-range/range.ts";

/** @hime5 desktop-shell.use-range-key.key */
const KEY = "m";

export const useRangeKey = (player: Option.Option<Player>): void => {
  const [anchor, setAnchor] = useAtom(anchorAtom);
  const [range, setRange] = useAtom(rangeAtom);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (Str.toLowerCase(event.key) !== KEY || event.repeat || ignoredKey(event)) {
        return;
      }
      if (Option.isSome(player)) {
        const next = marked({ anchor, range }, player.value.time().current);
        setAnchor(next.anchor);
        setRange(next.range);
      }
    };
    globalThis.addEventListener("keydown", onKey);
    return (): void => {
      globalThis.removeEventListener("keydown", onKey);
    };
  }, [player, anchor, range, setAnchor, setRange]);
};
