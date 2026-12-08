import { Option } from "effect";
import { useEffect } from "react";

import { ignoredKey } from "#/keys.ts";
import type { Player } from "#/player.ts";

/**
 * Key that toggles playback, the space bar as in common media players.
 * @hime5 desktop-shell.use-play-key.key
 */
const KEY = " ";

/** Toggles playback when the space bar is pressed outside text fields. */
export const usePlayKey = (player: Option.Option<Player>): void => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== KEY || ignoredKey(event) || Option.isNone(player)) {
        return;
      }
      event.preventDefault();
      player.value.toggle();
    };
    globalThis.addEventListener("keydown", onKey);
    return (): void => {
      globalThis.removeEventListener("keydown", onKey);
    };
  }, [player]);
};
