import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import { keyIn } from "#/analysis.ts";
import type { BarRange, KeySpan } from "#/analysis.ts";
import type { Bar, Song } from "#/index.ts";

/** @hime5 fumx.keys.unlabeled Label given to bars before any section mark, so they form one range of their own. */
const UNLABELED = "#song";

interface Labeled {
  readonly bar: Bar;
  readonly label: string;
}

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

export const keysOf = (song: Song): readonly KeySpan[] =>
  pipe(rangesOf(song), Arr.map(keyIn(song)), Arr.getSomes);

export const keyAt =
  (keys: readonly KeySpan[]) =>
  (bar: number): Option.Option<KeySpan> =>
    pipe(
      keys,
      Arr.findFirst((span) => Num.between(bar, { minimum: span.fromBar, maximum: span.toBar })),
    );
