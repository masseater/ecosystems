import { Option, pipe } from "effect";
import { Atom } from "effect/reactivity";

import { openedAtom } from "#/media/index.ts";

/** @hime5 desktop-shell.range.range */
export type Range = Readonly<{ from: number; to: number }>;

/** @hime5 desktop-shell.range.tone */
export type Tone = "plain" | "warn" | "faint" | "guess" | "guess-warn";

/** @hime5 desktop-shell.range.span */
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

/**
 * @hime5 desktop-shell.range.range-atom
 * @internal
 */
export const rangeAtom = perMedia(Option.none<Range>());

/**
 * @hime5 desktop-shell.range.anchor-atom
 * @internal
 */
export const anchorAtom = perMedia(Option.none<number>());

/**
 * @hime5 desktop-shell.range.selection
 * @internal
 */
export type Selection = Readonly<{
  anchor: Option.Option<number>;
  range: Option.Option<Range>;
}>;

export const spanOf = ([one, other]: readonly [number, number]): Range => ({
  from: Math.min(one, other),
  to: Math.max(one, other),
});

const openStart = ({ anchor, range }: Selection): Option.Option<number> =>
  pipe(
    anchor,
    Option.filter((start) =>
      Option.exists(range, ({ from, to }) => from === start && to === start),
    ),
  );

/** @internal */
export const marked = (selection: Selection, now: number): Selection =>
  Option.match(openStart(selection), {
    onNone: () => ({ anchor: Option.some(now), range: Option.some({ from: now, to: now }) }),
    onSome: (start) => ({ anchor: Option.none(), range: Option.some(spanOf([start, now])) }),
  });
