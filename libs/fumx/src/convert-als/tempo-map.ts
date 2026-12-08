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

/** @hime5 fumx.tempo-map.song-start Beat at which the arrangement begins; anything automated before it is clamped to the start. */
export const SONG_START = 0;

export interface Point {
  readonly beat: number;
  readonly value: number;
}

export interface TempoSegment {
  readonly beat: number;
  readonly bpm: number;
  readonly target: Option.Option<number>;
}

export interface MeterChange {
  readonly beat: number;
  readonly numerator: number;
  readonly denominator: number;
}

export interface Locator {
  readonly beat: number;
  readonly name: string;
}

const masterOf: From<LiveSet, Option.Option<AlsMaster>> = (liveSet) =>
  Option.orElse(Option.fromUndefinedOr(liveSet.MasterTrack), () =>
    Option.fromUndefinedOr(liveSet.MainTrack),
  );

interface Mixer {
  readonly Tempo: Parameter;
  readonly TimeSignature: Parameter;
}

const mixerOf: From<AlsMaster, Option.Option<Mixer>> = (master) =>
  pipe(
    Option.fromUndefinedOr(master.DeviceChain),
    Option.orElse(() => Option.fromUndefinedOr(master.MasterChain)),
    Option.map((chain) => chain.Mixer),
  );

const eventsOf = (events: {
  readonly FloatEvent?: readonly AutomationEvent[];
  readonly EnumEvent?: readonly AutomationEvent[];
  readonly BoolEvent?: readonly AutomationEvent[];
}): readonly AutomationEvent[] => [
  ...(events.FloatEvent ?? []),
  ...(events.EnumEvent ?? []),
  ...(events.BoolEvent ?? []),
];

export type Automated = Pick<AlsMaster, "AutomationEnvelopes">;

const automationEnvelopesOf = (owner: Automated): readonly AutomationEnvelope[] =>
  pipe(
    Option.fromUndefinedOr(owner.AutomationEnvelopes),
    Option.flatMap((envelopes) => Option.fromUndefinedOr(envelopes.Envelopes.AutomationEnvelope)),
    Option.getOrElse((): readonly AutomationEnvelope[] => []),
  );

const byTime = Order.mapInput(Order.Number, (event: AutomationEvent) => event.Time);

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

/** @hime5 fumx.tempo-map.single-event Count of a lone automation event, which Live writes even when nothing is automated, so the manual value is used instead. */
const SINGLE = 1;

/** @hime5 fumx.tempo-map.next-offset Offset from a breakpoint to the one following it, used to pair each tempo point with where its ramp ends. */
const NEXT = 1;

interface Automation {
  readonly events: readonly AutomationEvent[];
  readonly manual: Option.Option<number>;
}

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

const tempoAutomationOf = automationOf((mixer) => mixer.Tempo);

const pointsOf = (events: readonly AutomationEvent[]): readonly Point[] =>
  pipe(
    events,
    Arr.map((event): Point => ({ beat: event.Time, value: Number(event.Value) })),
  );

const tempoFrom =
  (resolve: From<Automation, readonly Point[]>): From<LiveSet, readonly Point[]> =>
  (liveSet) =>
    pipe(
      tempoAutomationOf(liveSet),
      Option.map(resolve),
      Option.getOrElse((): readonly Point[] => []),
    );

export const tempoEnvelopeOf: From<LiveSet, readonly Point[]> = tempoFrom(({ events }) =>
  pointsOf(events),
);

const manualPointsOf = tempoFrom(({ manual }) =>
  pipe(
    manual,
    Option.map((value): readonly Point[] => [{ beat: SONG_START, value }]),
    Option.getOrElse((): readonly Point[] => []),
  ),
);

export const tempoPointsOf: From<LiveSet, readonly Point[]> = (liveSet) => {
  const envelope = tempoEnvelopeOf(liveSet);
  const manual = manualPointsOf(liveSet);
  if (envelope.length > SINGLE || !Arr.isReadonlyArrayNonEmpty(manual)) {
    return envelope;
  }
  return manual;
};

const valueAt =
  (from: Point, to: Point): From<number, number> =>
  (beat) => {
    if (to.beat === from.beat) {
      return to.value;
    }
    return from.value + ((to.value - from.value) * (beat - from.beat)) / (to.beat - from.beat);
  };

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

const withoutRepeats = (segments: readonly TempoSegment[]): readonly TempoSegment[] => {
  let kept = Chunk.empty<TempoSegment>();
  for (const segment of segments) {
    kept = keptWith(kept, segment);
  }
  return Chunk.toReadonlyArray(kept);
};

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

const meterOfId = (beat: number, id: number): Option.Option<MeterChange> =>
  pipe(
    Option.fromNullishOr(decodeTimeSignatureId(id)),
    Option.map((signature) => ({
      beat: Math.max(beat, SONG_START),
      numerator: signature.num,
      denominator: signature.den,
    })),
  );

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

const byBeat = Order.mapInput(Order.Number, (locator: Locator) => locator.beat);

export const locatorsOf: From<LiveSet, readonly Locator[]> = (liveSet) =>
  pipe(
    Option.fromUndefinedOr(liveSet.Locators),
    Option.flatMap((locators) => Option.fromUndefinedOr(locators.Locators.Locator)),
    Option.getOrElse((): readonly AlsLocator[] => []),
    Arr.map((locator): Locator => ({ beat: locator.Time.Value, name: locator.Name.Value })),
    Arr.sortBy(byBeat),
  );
