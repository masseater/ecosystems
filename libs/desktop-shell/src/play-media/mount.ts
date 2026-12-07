import { Match } from "effect";
import type { Effect, Scope } from "effect";

import { mountFile } from "#/play-media/file.ts";
import { mountNiconico } from "#/play-media/niconico.ts";
import { mountSoundcloud } from "#/play-media/soundcloud.ts";
import { mountYoutube } from "#/play-media/youtube.ts";
import type { Mount, Player } from "#/player.ts";

/** Mounts the embedded player that fits the site the opened media comes from. */
export const mountPlayer = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  Match.value(mount.opened.media.source.site).pipe(
    Match.when("youtube", () => mountYoutube(mount)),
    Match.when("niconico", () => mountNiconico(mount)),
    Match.when("soundcloud", () => mountSoundcloud(mount)),
    Match.when("file", () => mountFile(mount)),
    Match.exhaustive,
  );
