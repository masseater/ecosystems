import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

import { overlapOf } from "#/analysis.ts";
import type { Sounding } from "#/analysis.ts";
import type { Report, RuleContext } from "#/check-songs/index.ts";
import type { Role } from "#/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";

/**
 * Number of sixteenth notes in a whole note, used to derive the shortest overlap that counts.
 * @hime5 fumx.voices.sixteenths-per-whole
 */
const SIXTEENTHS_PER_WHOLE = 16;

/**
 * Length of a sixteenth note in ticks, the minimum overlap for two notes to be held together.
 * @hime5 fumx.voices.sixteenth
 */
const SIXTEENTH = TICKS_PER_WHOLE / SIXTEENTHS_PER_WHOLE;

/**
 * Roles that carry a melodic line, which voice-leading rules treat as the upper voice.
 * @hime5 fumx.voices.melodic-roles
 */
export const MELODIC: readonly Role[] = ["melody", "countermelody"];

/** Builds a filter that keeps notes whose track plays one of the given roles. */
export const hasRole =
  (roles: readonly Role[]) =>
  (sounding: Sounding): boolean =>
    Option.exists(sounding.role, (role) => Arr.contains(roles, role));

/** Tells whether a note has pitch, meaning it is not on a drum track. */
export const isPitched = (sounding: Sounding): boolean =>
  !Option.exists(sounding.role, (role) => role === "drums");

/** Orders notes by when they begin. */
const byStart = Order.mapInput(Order.Number, (sounding: Sounding) => sounding.start);

/** Orders notes from low to high by MIDI number. */
const byPitch = Order.mapInput(Order.Number, (sounding: Sounding) => sounding.midi);

/** Puts notes in the order they begin. */
export const sortByStart = (soundings: readonly Sounding[]): readonly Sounding[] =>
  Arr.sort(soundings, byStart);

/** Puts notes in order from low to high. */
export const sortByPitch = (soundings: readonly Sounding[]): readonly Sounding[] =>
  Arr.sort(soundings, byPitch);

/** Picks the top note of a non-empty group. */
export const highest = (soundings: Arr.NonEmptyReadonlyArray<Sounding>): Sounding =>
  Arr.max(soundings, byPitch);

/** Picks the bottom note of a non-empty group. */
export const lowest = (soundings: Arr.NonEmptyReadonlyArray<Sounding>): Sounding =>
  Arr.min(soundings, byPitch);

/** Two notes that sound together, the earlier-started one first. */
export type Pair = readonly [Sounding, Sounding];

/** Tells whether an earlier note has not yet ended when a new note begins. */
const stillSounding =
  (sounding: Sounding) =>
  (active: Sounding): boolean =>
    active.end > sounding.start;

/** Tells whether two notes overlap for at least a sixteenth, so a passing touch does not count. */
const heldTogether =
  (sounding: Sounding) =>
  (other: Sounding): boolean =>
    overlapOf(other)(sounding) >= SIXTEENTH;

/** Lists every pair of notes that are held together, sweeping through the song in time order. */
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

/** Callback that records a finding at most once per key. */
export type Reporter = (key: string, report: Report) => void;

/** Wraps a rule's report callback so that repeated findings with the same key are dropped. */
export const reporterOf = (context: RuleContext): Reporter => {
  const seen = new Set<string>();
  return (key, report) => {
    if (!seen.has(key)) {
      seen.add(key);
      context.report(report);
    }
  };
};

/** Splits notes into non-empty groups sharing a computed key. */
const groupedBy = (
  soundings: readonly Sounding[],
  key: (sounding: Sounding) => string,
): readonly Arr.NonEmptyReadonlyArray<Sounding>[] => Rec.values(Arr.groupBy(soundings, key));

/** Splits notes by track, each track in time order. */
export const tracksOf = (soundings: readonly Sounding[]): readonly (readonly Sounding[])[] =>
  pipe(
    groupedBy(soundings, (sounding) => sounding.track),
    Arr.map(sortByStart),
  );

/** Lists the notes that are sounding at a given tick. */
export const soundingAt =
  (soundings: readonly Sounding[]) =>
  (tick: number): readonly Sounding[] =>
    pipe(
      soundings,
      Arr.filter((sounding) => sounding.start <= tick && tick < sounding.end),
    );

/** Notes that all begin at the same tick. */
export type Onset = Arr.NonEmptyReadonlyArray<Sounding>;

/** Orders groups of simultaneous notes by when they begin. */
const byOnset = Order.mapInput(byStart, (group: Onset) => Arr.headNonEmpty(group));

/** Groups notes by start tick, in time order. */
export const onsetsOf = (soundings: readonly Sounding[]): readonly Onset[] =>
  Arr.sort(
    groupedBy(soundings, (sounding) => String(sounding.start)),
    byOnset,
  );

/** Takes the highest note at each attack, giving the line a listener hears on top. */
export const topLineOf = (soundings: readonly Sounding[]): readonly Sounding[] =>
  pipe(onsetsOf(soundings), Arr.map(highest));

/**
 * Offset from an item to the one after it when pairing adjacent values.
 * @hime5 fumx.voices.next-offset
 */
export const NEXT = 1;

/** Pairs each value with the one that follows it. */
export const neighborsOf = <Value>(
  values: readonly Value[],
): readonly (readonly [Value, Value])[] => Arr.zip(values, Arr.drop(values, NEXT));
