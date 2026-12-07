import { Match, Option } from "effect";
import { Atom } from "effect/reactivity";

import type { Opened, Source } from "#/media-notes/index.ts";

/**
 * Media currently opened in the shell, if any; state tied to one media resets when it changes.
 * @internal
 * @hime5 desktop-shell.media.opened-atom
 */
export const openedAtom = Atom.make(Option.none<Opened>()).pipe(Atom.keepAlive);

/** Identifies a media by its site and id, for storing notes per media. */
export const keyOf = ({ site, id }: Source): string => `${site}:${id}`;

/** Address of the media's page on its site, or nothing for a local file. */
export const pageOf = ({ site, id }: Source): Option.Option<string> =>
  Match.value(site).pipe(
    Match.when("youtube", () => Option.some(`https://www.youtube.com/watch?v=${id}`)),
    Match.when("niconico", () => Option.some(`https://www.nicovideo.jp/watch/${id}`)),
    Match.when("soundcloud", () => Option.some(`https://soundcloud.com/${id}`)),
    Match.when("file", () => Option.none()),
    Match.exhaustive,
  );
