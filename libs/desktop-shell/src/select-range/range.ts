import { Option } from "effect";
import { Atom } from "effect/reactivity";

import { openedAtom } from "#/media/index.ts";

export type Range = Readonly<{ from: number; to: number }>;

export type Tone = "plain" | "warn" | "faint" | "guess" | "guess-warn";

export type Span = Readonly<{ key: string; from: number; to: number; tone: Tone }>;

/** @internal */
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

/** @hime5 desktop-shell.range.range-atom Stretch of the current media the person selected, if any. @internal */
export const rangeAtom = perMedia(Option.none<Range>());

/** @hime5 desktop-shell.range.anchor-atom Time where a selection was started and is waiting for its other end, if any. @internal */
export const anchorAtom = perMedia(Option.none<number>());

export const spanOf = ([one, other]: readonly [number, number]): Range => ({
  from: Math.min(one, other),
  to: Math.max(one, other),
});
