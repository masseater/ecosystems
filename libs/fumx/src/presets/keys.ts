import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import { keyIn } from "#/analysis.ts";
import type { BarRange, KeySpan } from "#/analysis.ts";
import type { Bar, Song } from "#/index.ts";

/**
 * Label given to bars before any section mark, so they form one range of their own.
 * @hime5 fumx.keys.unlabeled
 */
const UNLABELED = "#song";

/** A bar paired with the section it belongs to. */
interface Labeled {
  readonly bar: Bar;
  readonly label: string;
}

/** Assigns each bar the section it starts or carries over from the bar before. */
const labeled = (bars: readonly Bar[]): readonly Labeled[] =>
  Arr.reduce(bars, Arr.empty<Labeled>(), (done, bar) => {
    const carried = pipe(
      Arr.last(done),
      Option.filter((previous) => !Str.startsWith("#")(previous.label)),
      Option.map((previous) => previous.label),
    );
    const label = pipe(
      bar.section,
      Option.orElse(() => carried),
      Option.getOrElse(() => UNLABELED),
    );
    return Arr.append(done, { bar, label });
  });

/** Splits a song into consecutive bar ranges that share one section. */
const rangesOf = (song: Song): readonly BarRange[] =>
  pipe(
    Arr.match(labeled(song.bars), {
      onEmpty: (): readonly Arr.NonEmptyReadonlyArray<Labeled>[] => [],
      onNonEmpty: (bars) => Arr.groupWith(bars, (left, right) => left.label === right.label),
    }),
    Arr.map(Arr.map(({ bar }) => bar)),
    Arr.map((bars) => ({
      fromBar: Arr.headNonEmpty(bars).index,
      toBar: Arr.lastNonEmpty(bars).index,
    })),
  );

/** Estimates the key of each section of a song, leaving out sections without one. */
export const keysOf = (song: Song): readonly KeySpan[] =>
  pipe(rangesOf(song), Arr.map(keyIn(song)), Arr.getSomes);

/** Finds the estimated key in effect at a bar. */
export const keyAt =
  (keys: readonly KeySpan[]) =>
  (bar: number): Option.Option<KeySpan> =>
    pipe(
      keys,
      Arr.findFirst((span) => Num.between(bar, { minimum: span.fromBar, maximum: span.toBar })),
    );
