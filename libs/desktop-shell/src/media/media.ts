import { Match, Option } from "effect";
import { Atom } from "effect/reactivity";

import type { Opened, Source } from "#/media-notes/index.ts";

/** @hime5 desktop-shell.media.opened-atom Media currently opened in the shell, if any; state tied to one media resets when it changes. @internal */
export const openedAtom = Atom.make(Option.none<Opened>()).pipe(Atom.keepAlive);

export const keyOf = ({ site, id }: Source): string => `${site}:${id}`;

export const pageOf = ({ site, id }: Source): Option.Option<string> =>
  Match.value(site).pipe(
    Match.when("youtube", () => Option.some(`https://www.youtube.com/watch?v=${id}`)),
    Match.when("niconico", () => Option.some(`https://www.nicovideo.jp/watch/${id}`)),
    Match.when("soundcloud", () => Option.some(`https://soundcloud.com/${id}`)),
    Match.when("file", () => Option.none()),
    Match.exhaustive,
  );
