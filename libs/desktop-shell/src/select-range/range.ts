import { Option } from "effect";
import { Atom } from "effect/reactivity";

import { openedAtom } from "#/media/index.ts";

/** Selected stretch of the media, in seconds from the start. */
export type Range = Readonly<{ from: number; to: number }>;

/** How a marked stretch is drawn on the timeline: plain, warning, faint or a guess. */
export type Tone = "plain" | "warn" | "faint" | "guess" | "guess-warn";

/** Marked stretch drawn on the timeline, with a key and how it is drawn. */
export type Span = Readonly<{ key: string; from: number; to: number; tone: Tone }>;

/**
 * Writable state that goes back to its initial value whenever another media is opened.
 * @internal
 */
export const perMedia = <Value>(initial: Value): Atom.Writable<Value> =>
  Atom.writable(
    (get) => {
      get(openedAtom);
      return initial;
    },
    (context, value: Value) => {
      context.setSelf(value);
    },
  ).pipe(Atom.keepAlive);

/**
 * Stretch of the current media the person selected, if any.
 * @internal
 * @hime5 desktop-shell.range.range-atom
 */
export const rangeAtom = perMedia(Option.none<Range>());

/**
 * Time where a selection was started and is waiting for its other end, if any.
 * @internal
 * @hime5 desktop-shell.range.anchor-atom
 */
export const anchorAtom = perMedia(Option.none<number>());

/** Orders two marked times into a stretch from the earlier to the later. */
export const spanOf = ([one, other]: readonly [number, number]): Range => ({
  from: Math.min(one, other),
  to: Math.max(one, other),
});
