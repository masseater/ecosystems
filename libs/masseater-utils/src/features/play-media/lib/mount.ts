import { Match } from "effect";
import type { Effect, Scope } from "effect";

import { mountFile } from "#/features/play-media/lib/file.ts";
import { mountNiconico } from "#/features/play-media/lib/niconico.ts";
import { mountSoundcloud } from "#/features/play-media/lib/soundcloud.ts";
import { mountYoutube } from "#/features/play-media/lib/youtube.ts";
import type { Mount, Player } from "#/shared/lib/player.ts";

export const mountPlayer = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  Match.value(mount.opened.media.source.site).pipe(
    Match.when("youtube", () => mountYoutube(mount)),
    Match.when("niconico", () => mountNiconico(mount)),
    Match.when("soundcloud", () => mountSoundcloud(mount)),
    Match.when("file", () => mountFile(mount)),
    Match.exhaustive,
  );
