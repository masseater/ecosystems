import { decodeTimeSignatureId } from "ableton-als";
import { Array as Arr, Chunk, Option, Order, pipe } from "effect";

import type { From } from "#/from.ts";

import type {
  AlsLocator,
  AlsMaster,
  AutomationEnvelope,
  AutomationEvent,
  LiveSet,
  Parameter,
} from "./live-set.ts";

/**
 * Beat at which the arrangement begins; anything automated before it is clamped to the start.
 * @hime5 fumx.tempo-map.song-start
 */
export const SONG_START = 0;

/** One automation breakpoint: a value reached at a beat. */
export interface Point {
  readonly beat: number;
  readonly value: number;
}

/**
 * Part of the tempo map starting at a beat, holding a fixed tempo or ramping toward a later one.
 */
export interface TempoSegment {
  readonly beat: number;
  readonly bpm: number;
  readonly target: Option.Option<number>;
}

/** Time signature that takes effect at a beat. */
export interface MeterChange {
  readonly beat: number;
  readonly numerator: number;
  readonly denominator: number;
}

/** Named marker placed at a beat of the arrangement, such as a section label. */
export interface Locator {
  readonly beat: number;
  readonly name: string;
}

/**
 * Finds the main track of a Live Set, which older versions call MasterTrack and newer ones
 * MainTrack.
 */
const masterOf: From<LiveSet, Option.Option<AlsMaster>> = (liveSet) =>
  Option.orElse(Option.fromUndefinedOr(liveSet.MasterTrack), () =>
    Option.fromUndefinedOr(liveSet.MainTrack),
  );

/** Global mixer parameters of the main track that carry tempo and time signature. */
interface Mixer {
  readonly Tempo: Parameter;
  readonly TimeSignature: Parameter;
}

/** Finds the mixer of the main track under either chain name that Live versions use. */
const mixerOf: From<AlsMaster, Option.Option<Mixer>> = (master) =>
  pipe(
    Option.fromUndefinedOr(master.DeviceChain),
    Option.orElse(() => Option.fromUndefinedOr(master.MasterChain)),
    Option.map((chain) => chain.Mixer),
  );

/** Gathers the float, enum and boolean automation events of an envelope into one list. */
const eventsOf = (events: {
  readonly FloatEvent?: readonly AutomationEvent[];
  readonly EnumEvent?: readonly AutomationEvent[];
  readonly BoolEvent?: readonly AutomationEvent[];
}): readonly AutomationEvent[] => [
  ...(events.FloatEvent ?? []),
  ...(events.EnumEvent ?? []),
  ...(events.BoolEvent ?? []),
];

/** Anything in a Live Set that may carry automation envelopes. */
export type Automated = Pick<AlsMaster, "AutomationEnvelopes">;

/** Lists the automation envelopes a track holds, empty when it has none. */
const automationEnvelopesOf = (owner: Automated): readonly AutomationEnvelope[] =>
  pipe(
    Option.fromUndefinedOr(owner.AutomationEnvelopes),
    Option.flatMap((envelopes) => Option.fromUndefinedOr(envelopes.Envelopes.AutomationEnvelope)),
    Option.getOrElse((): readonly AutomationEnvelope[] => []),
  );

/** Orders automation events from earliest to latest. */
const byTime = Order.mapInput(Order.Number, (event: AutomationEvent) => event.Time);

/**
 * Collects the automation events of a parameter, from its arranger automation or from the envelope
 * that targets it, sorted by time.
 */
export const envelopeOf =
  (owner: Automated): From<Parameter, readonly AutomationEvent[]> =>
  (parameter) => {
    const inline = pipe(
      Option.fromUndefinedOr(parameter.ArrangerAutomation),
      Option.map((automation) => automation.Events),
    );
    const pointed = pipe(
      Option.fromUndefinedOr(parameter.AutomationTarget),
      Option.flatMap((target) =>
        pipe(
          automationEnvelopesOf(owner),
          Arr.findFirst((envelope) => envelope.EnvelopeTarget.PointeeId.Value === target.Id),
        ),
      ),
      Option.map((envelope) => envelope.Automation.Events),
    );
    return pipe(
      Option.orElse(pointed, () => inline),
      Option.map(eventsOf),
      Option.getOrElse((): readonly AutomationEvent[] => []),
      Arr.sortBy(byTime),
    );
  };

/**
 * Count of a lone automation event, which Live writes even when nothing is automated, so the manual
 * value is used instead.
 * @hime5 fumx.tempo-map.single-event
 */
const SINGLE = 1;

/**
 * Offset from a breakpoint to the one following it, used to pair each tempo point with where its
 * ramp ends.
 * @hime5 fumx.tempo-map.next-offset
 */
const NEXT = 1;

/** Automation events of a main-track parameter together with its manual value. */
interface Automation {
  readonly events: readonly AutomationEvent[];
  readonly manual: Option.Option<number>;
}

/** Reads the automation and manual value of a chosen main-track mixer parameter from a Live Set. */
const automationOf =
  (select: From<Mixer, Parameter>): From<LiveSet, Option.Option<Automation>> =>
  (liveSet) =>
    pipe(
      masterOf(liveSet),
      Option.flatMap((master) =>
        pipe(
          mixerOf(master),
          Option.map((mixer): Automation => {
            const parameter = select(mixer);
            return {
              events: envelopeOf(master)(parameter),
              manual: pipe(
                Option.fromUndefinedOr(parameter.Manual),
                Option.map((manual) => manual.Value),
              ),
            };
          }),
        ),
      ),
    );

/** Reads the tempo automation and manual tempo of a Live Set. */
const tempoAutomationOf = automationOf((mixer) => mixer.Tempo);

/** Turns automation events into numeric breakpoints by beat. */
const pointsOf = (events: readonly AutomationEvent[]): readonly Point[] =>
  pipe(
    events,
    Arr.map((event): Point => ({ beat: event.Time, value: Number(event.Value) })),
  );

/**
 * Derives tempo breakpoints from the tempo automation of a Live Set, empty when the set has none.
 */
const tempoFrom =
  (resolve: From<Automation, readonly Point[]>): From<LiveSet, readonly Point[]> =>
  (liveSet) =>
    pipe(
      tempoAutomationOf(liveSet),
      Option.map(resolve),
      Option.getOrElse((): readonly Point[] => []),
    );

/** Tempo breakpoints written in the tempo automation of a Live Set. */
export const tempoEnvelopeOf: From<LiveSet, readonly Point[]> = tempoFrom(({ events }) =>
  pointsOf(events),
);

/** Fixed tempo set by hand on the main track, as a single breakpoint at the song start. */
const manualPointsOf = tempoFrom(({ manual }) =>
  pipe(
    manual,
    Option.map((value): readonly Point[] => [{ beat: SONG_START, value }]),
    Option.getOrElse((): readonly Point[] => []),
  ),
);

/**
 * Tempo breakpoints of a Live Set, using the manual tempo when the automation holds no real
 * changes.
 */
export const tempoPointsOf: From<LiveSet, readonly Point[]> = (liveSet) => {
  const envelope = tempoEnvelopeOf(liveSet);
  const manual = manualPointsOf(liveSet);
  if (envelope.length > SINGLE || !Arr.isReadonlyArrayNonEmpty(manual)) {
    return envelope;
  }
  return manual;
};

/** Interpolates linearly between two breakpoints at a beat, as Live ramps tempo. */
const valueAt =
  (from: Point, to: Point): From<number, number> =>
  (beat) => {
    if (to.beat === from.beat) {
      return to.value;
    }
    return from.value + ((to.value - from.value) * (beat - from.beat)) / (to.beat - from.beat);
  };

/**
 * Turns a breakpoint and the one after it into a tempo-map entry, clamped to the song start,
 * ramping only when the tempo actually changes.
 */
const segmentOf = (from: Point, next: Option.Option<Point>): TempoSegment => {
  const start = Math.max(from.beat, SONG_START);
  return Option.match(next, {
    onNone: () => ({ beat: start, bpm: from.value, target: Option.none() }),
    onSome: (to) => {
      const bpm = valueAt(from, to)(start);
      if (to.beat <= start || to.value === bpm) {
        return { beat: start, bpm, target: Option.none() };
      }
      return { beat: start, bpm, target: Option.some(to.value) };
    },
  });
};

/**
 * Adds an entry to the tempo map, replacing an earlier one at the same beat and dropping it when it
 * repeats a steady tempo.
 */
const keptWith = (
  kept: Chunk.Chunk<TempoSegment>,
  segment: TempoSegment,
): Chunk.Chunk<TempoSegment> => {
  const earlier = pipe(
    Chunk.last(kept),
    Option.filter((last) => last.beat === segment.beat),
    Option.match({ onNone: () => kept, onSome: () => Chunk.dropRight(kept, SINGLE) }),
  );
  const redundant = pipe(
    Chunk.last(earlier),
    Option.exists(
      (last) =>
        Option.isNone(last.target) && Option.isNone(segment.target) && last.bpm === segment.bpm,
    ),
  );
  if (redundant) {
    return earlier;
  }
  return Chunk.append(earlier, segment);
};

/**
 * Removes entries that share a beat or repeat the tempo before them, so the map lists only real
 * changes.
 */
const withoutRepeats = (segments: readonly TempoSegment[]): readonly TempoSegment[] => {
  let kept = Chunk.empty<TempoSegment>();
  for (const segment of segments) {
    kept = keptWith(kept, segment);
  }
  return Chunk.toReadonlyArray(kept);
};

/** Builds the tempo map from breakpoints, dropping those that end before the song starts. */
export const tempoSegmentsOf: From<readonly Point[], readonly TempoSegment[]> = (points) =>
  pipe(
    points,
    Arr.map((point, index) => ({ point, next: Arr.get(points, index + NEXT) })),
    Arr.filter(({ next }) =>
      Option.match(next, { onNone: () => true, onSome: (to) => to.beat > SONG_START }),
    ),
    Arr.map(({ point, next }) => segmentOf(point, next)),
    withoutRepeats,
  );

/** Decodes Live's numeric time-signature id into a meter change at a beat. */
const meterOfId = (beat: number, id: number): Option.Option<MeterChange> =>
  pipe(
    Option.fromNullishOr(decodeTimeSignatureId(id)),
    Option.map((signature) => ({
      beat: Math.max(beat, SONG_START),
      numerator: signature.num,
      denominator: signature.den,
    })),
  );

/**
 * Time-signature changes of a Live Set, keeping the last change at each beat or the manual meter
 * when nothing is automated.
 */
export const metersOf: From<LiveSet, readonly MeterChange[]> = (liveSet) =>
  pipe(
    automationOf((mixer) => mixer.TimeSignature)(liveSet),
    Option.map(({ events, manual }) => {
      if (events.length > SINGLE || Option.isNone(manual)) {
        return pipe(
          events,
          Arr.map((event) => meterOfId(event.Time, Number(event.Value))),
          Arr.getSomes,
          Arr.reverse,
          Arr.dedupeAdjacentWith((later, earlier) => later.beat === earlier.beat),
          Arr.reverse,
        );
      }
      return Option.toArray(meterOfId(SONG_START, manual.value));
    }),
    Option.getOrElse((): readonly MeterChange[] => []),
  );

/** Orders locators from earliest to latest. */
const byBeat = Order.mapInput(Order.Number, (locator: Locator) => locator.beat);

/** Arrangement markers of a Live Set in beat order. */
export const locatorsOf: From<LiveSet, readonly Locator[]> = (liveSet) =>
  pipe(
    Option.fromUndefinedOr(liveSet.Locators),
    Option.flatMap((locators) => Option.fromUndefinedOr(locators.Locators.Locator)),
    Option.getOrElse((): readonly AlsLocator[] => []),
    Arr.map((locator): Locator => ({ beat: locator.Time.Value, name: locator.Name.Value })),
    Arr.sortBy(byBeat),
  );
