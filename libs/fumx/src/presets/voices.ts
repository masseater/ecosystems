import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

import { overlapOf } from "#/analysis.ts";
import type { Sounding } from "#/analysis.ts";
import type { Report, RuleContext } from "#/check-songs/index.ts";
import type { Role } from "#/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";

/** @hime5 fumx.voices.sixteenths-per-whole Number of sixteenth notes in a whole note, used to derive the shortest overlap that counts. */
const SIXTEENTHS_PER_WHOLE = 16;

/** @hime5 fumx.voices.sixteenth Length of a sixteenth note in ticks, the minimum overlap for two notes to be held together. */
const SIXTEENTH = TICKS_PER_WHOLE / SIXTEENTHS_PER_WHOLE;

/** @hime5 fumx.voices.melodic-roles Roles that carry a melodic line, which voice-leading rules treat as the upper voice. */
export const MELODIC: readonly Role[] = ["melody", "countermelody"];

export const hasRole =
  (roles: readonly Role[]) =>
  (sounding: Sounding): boolean =>
    Option.exists(sounding.role, (role) => Arr.contains(roles, role));

export const isPitched = (sounding: Sounding): boolean =>
  !Option.exists(sounding.role, (role) => role === "drums");

const byStart = Order.mapInput(Order.Number, (sounding: Sounding) => sounding.start);

const byPitch = Order.mapInput(Order.Number, (sounding: Sounding) => sounding.midi);

export const sortByStart = (soundings: readonly Sounding[]): readonly Sounding[] =>
  Arr.sort(soundings, byStart);

export const sortByPitch = (soundings: readonly Sounding[]): readonly Sounding[] =>
  Arr.sort(soundings, byPitch);

export const highest = (soundings: Arr.NonEmptyReadonlyArray<Sounding>): Sounding =>
  Arr.max(soundings, byPitch);

export const lowest = (soundings: Arr.NonEmptyReadonlyArray<Sounding>): Sounding =>
  Arr.min(soundings, byPitch);

export type Pair = readonly [Sounding, Sounding];

const stillSounding =
  (sounding: Sounding) =>
  (active: Sounding): boolean =>
    active.end > sounding.start;

const heldTogether =
  (sounding: Sounding) =>
  (other: Sounding): boolean =>
    overlapOf(other)(sounding) >= SIXTEENTH;

export const overlappingPairs = (soundings: readonly Sounding[]): readonly Pair[] => {
  const pairs: Pair[] = [];
  let active: readonly Sounding[] = [];
  for (const sounding of sortByStart(soundings)) {
    active = pipe(active, Arr.filter(stillSounding(sounding)));
    for (const other of pipe(active, Arr.filter(heldTogether(sounding)))) {
      pairs.push([other, sounding]);
    }
    active = [...active, sounding];
  }
  return pairs;
};

export type Reporter = (key: string, report: Report) => void;

export const reporterOf = (context: RuleContext): Reporter => {
  const seen = new Set<string>();
  return (key, report) => {
    if (!seen.has(key)) {
      seen.add(key);
      context.report(report);
    }
  };
};

const groupedBy = (
  soundings: readonly Sounding[],
  key: (sounding: Sounding) => string,
): readonly Arr.NonEmptyReadonlyArray<Sounding>[] => Rec.values(Arr.groupBy(soundings, key));

export const tracksOf = (soundings: readonly Sounding[]): readonly (readonly Sounding[])[] =>
  pipe(
    groupedBy(soundings, (sounding) => sounding.track),
    Arr.map(sortByStart),
  );

export const soundingAt =
  (soundings: readonly Sounding[]) =>
  (tick: number): readonly Sounding[] =>
    pipe(
      soundings,
      Arr.filter((sounding) => sounding.start <= tick && tick < sounding.end),
    );

export type Onset = Arr.NonEmptyReadonlyArray<Sounding>;

const byOnset = Order.mapInput(byStart, (group: Onset) => Arr.headNonEmpty(group));

export const onsetsOf = (soundings: readonly Sounding[]): readonly Onset[] =>
  Arr.sort(
    groupedBy(soundings, (sounding) => String(sounding.start)),
    byOnset,
  );

export const topLineOf = (soundings: readonly Sounding[]): readonly Sounding[] =>
  pipe(onsetsOf(soundings), Arr.map(highest));

/** @hime5 fumx.voices.next-offset Offset from an item to the one after it when pairing adjacent values. */
export const NEXT = 1;

export const neighborsOf = <Value>(
  values: readonly Value[],
): readonly (readonly [Value, Value])[] => Arr.zip(values, Arr.drop(values, NEXT));
