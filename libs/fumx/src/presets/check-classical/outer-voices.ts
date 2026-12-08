import { Array as Arr, Option, Order, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { MELODIC, hasRole, highest, lowest, soundingAt } from "#/presets/voices.ts";

/**
 * The melody's top note and the bass's bottom note sounding at one tick, as compared by classical
 * voice-leading rules.
 */
export interface OuterPair {
  readonly tick: number;
  readonly melody: Sounding;
  readonly bass: Sounding;
}

/** Chooses one note among those sounding at a tick, or nothing when none sound. */
const pickAt =
  (
    soundings: readonly Sounding[],
    pick: (found: Arr.NonEmptyReadonlyArray<Sounding>) => Sounding,
  ) =>
  (tick: number): Option.Option<Sounding> =>
    pipe(
      soundingAt(soundings)(tick),
      Arr.match({ onEmpty: () => Option.none(), onNonEmpty: (found) => Option.some(pick(found)) }),
    );

/**
 * Lists the soprano and bass notes at every attack where both a melodic part and a bass part are
 * sounding.
 */
export const outerVoicesOf = (soundings: readonly Sounding[]): readonly OuterPair[] => {
  const melodic = pipe(soundings, Arr.filter(hasRole(MELODIC)));
  const low = pipe(soundings, Arr.filter(hasRole(["bass"])));
  const topAt = pickAt(melodic, highest);
  const bottomAt = pickAt(low, lowest);
  const ticks = pipe(
    [...melodic, ...low],
    Arr.map((sounding) => sounding.start),
    Arr.dedupe,
    (all) => Arr.sort(all, Order.Number),
  );
  const pairAt = (tick: number): Option.Option<OuterPair> =>
    pipe(
      Option.all({ melody: topAt(tick), bass: bottomAt(tick) }),
      Option.map(({ melody, bass }) => ({ tick, melody, bass })),
    );
  return pipe(ticks, Arr.map(pairAt), Arr.getSomes);
};
