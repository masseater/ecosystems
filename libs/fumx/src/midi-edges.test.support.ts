import { Array as Arr, Order, pipe } from "effect";
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

/** @hime5 fumx.test.midi-edges.ppq */
const PPQ = 960;

/** @hime5 fumx.test.midi-edges.quintuplet */
const QUINTUPLET = 5;

/** @hime5 fumx.test.midi-edges.fifth */
const FIFTH = PPQ / QUINTUPLET;

/** @hime5 fumx.test.midi-edges.count */
const COUNT = { two: 2, three: 3, four: 4, six: 6 } as const;

/** @hime5 fumx.test.midi-edges.eighth */
const EIGHTH = PPQ / COUNT.two;

/** @hime5 fumx.test.midi-edges.beat */
const BEAT = { first: 0, second: PPQ, third: PPQ * COUNT.two, seventh: PPQ * COUNT.six } as const;

/** @hime5 fumx.test.midi-edges.fifths */
const FIFTHS = {
  second: FIFTH * COUNT.two,
  third: FIFTH * COUNT.three,
  fourth: FIFTH * COUNT.four,
} as const;

/** @hime5 fumx.test.midi-edges.length */
const LENGTH = { beat: PPQ, twoBeats: PPQ * COUNT.two, fourBeats: PPQ * COUNT.four } as const;

/** @hime5 fumx.test.midi-edges.waltz-bar */
const WALTZ_BAR = PPQ * COUNT.three;

/** @hime5 fumx.test.midi-edges.channel */
const CHANNEL = 0;

/** @hime5 fumx.test.midi-edges.release */
const RELEASE = 64;

/** @hime5 fumx.test.midi-edges.tempo-120 */
const TEMPO_120 = 500_000;

/** @hime5 fumx.test.midi-edges.clicks */
const CLICKS = 24;

/** @hime5 fumx.test.midi-edges.thirty-seconds */
const THIRTY_SECONDS = 8;

/** @hime5 fumx.test.midi-edges.no-delay */
const NO_DELAY = 0;

/** @hime5 fumx.test.midi-edges.format */
const FORMAT = 1;

/** @hime5 fumx.test.midi-edges.pitch */
const PITCH = { lowest: 0, c4: 60, d4: 62, e4: 64, f4: 65, g4: 67, c5: 72, highest: 127 } as const;

/** @hime5 fumx.test.midi-edges.velocity */
const VELOCITY = { quietest: 1, soft: 70, medium: 90, warm: 80, loudest: 127 } as const;

/** @hime5 fumx.test.midi-edges.meter */
const METER = {
  waltz: { numerator: 3, denominator: 4 },
  jig: { numerator: 6, denominator: 8 },
} as const;

/** @hime5 fumx.test.midi-edges.event-body */
type EventBody = MidiEvent extends infer Event
  ? Event extends MidiEvent
    ? Omit<Event, "deltaTime">
    : never
  : never;

/** @hime5 fumx.test.midi-edges.at */
interface At {
  readonly at: number;
  readonly event: EventBody;
}

/** @hime5 fumx.test.midi-edges.note-spec */
export interface NoteSpec {
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
  readonly velocity: number;
}

const byAt = Order.mapInput(Order.Number, (item: At) => item.at);

const relative = (events: readonly At[]): readonly MidiEvent[] =>
  pipe(
    Arr.sort(events, byAt),
    Arr.mapAccum(NO_DELAY, (previous, item): readonly [number, MidiEvent] => [
      item.at,
      { deltaTime: item.at - previous, ...item.event },
    ]),
    ([, events_]) => events_,
  );

const noteOf = ({ at, length, pitch, velocity }: NoteSpec): readonly At[] => [
  { at, event: { type: "noteOn", channel: CHANNEL, noteNumber: pitch, velocity } },
  {
    at: at + length,
    event: { type: "noteOff", channel: CHANNEL, noteNumber: pitch, velocity: RELEASE },
  },
];

const meterAt = (
  at: number,
  meter: { readonly numerator: number; readonly denominator: number },
): At => ({
  at,
  event: {
    type: "timeSignature",
    meta: true,
    numerator: meter.numerator,
    denominator: meter.denominator,
    metronome: CLICKS,
    thirtyseconds: THIRTY_SECONDS,
  },
});

/** @hime5 fumx.test.midi-edges.conductor */
const conductor: readonly At[] = [
  { at: BEAT.first, event: { type: "trackName", meta: true, text: "Edges" } },
  meterAt(BEAT.first, METER.waltz),
  { at: BEAT.first, event: { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO_120 } },
  meterAt(WALTZ_BAR, METER.jig),
];

/** @hime5 fumx.test.midi-edges.end */
const END: MidiEvent = { deltaTime: NO_DELAY, meta: true, type: "endOfTrack" };

const fileOf = (notes: readonly NoteSpec[]): Uint8Array => {
  const tracks = pipe(
    [conductor, pipe(notes, Arr.flatMap(noteOf))],
    Arr.map((track): MidiEvent[] => Arr.append(relative(track), END)),
  );
  return Uint8Array.from(
    writeMidi({ header: { format: FORMAT, numTracks: tracks.length, ticksPerBeat: PPQ }, tracks }),
  );
};

/** @hime5 fumx.test.midi-edges.extreme-notes */
export const EXTREME_NOTES: readonly NoteSpec[] = [
  { at: BEAT.first, length: LENGTH.beat, pitch: PITCH.lowest, velocity: VELOCITY.quietest },
  { at: BEAT.first, length: LENGTH.beat, pitch: PITCH.highest, velocity: VELOCITY.loudest },
  { at: BEAT.second, length: FIFTH, pitch: PITCH.c4, velocity: VELOCITY.medium },
  { at: BEAT.second + FIFTH, length: FIFTH, pitch: PITCH.d4, velocity: VELOCITY.medium },
  { at: BEAT.second + FIFTHS.second, length: FIFTH, pitch: PITCH.e4, velocity: VELOCITY.medium },
  { at: BEAT.second + FIFTHS.third, length: FIFTH, pitch: PITCH.f4, velocity: VELOCITY.medium },
  { at: BEAT.second + FIFTHS.fourth, length: FIFTH, pitch: PITCH.g4, velocity: VELOCITY.medium },
  { at: BEAT.third, length: LENGTH.fourBeats, pitch: PITCH.c5, velocity: VELOCITY.warm },
  { at: BEAT.seventh, length: EIGHTH, pitch: PITCH.c4, velocity: VELOCITY.soft },
  { at: BEAT.seventh + EIGHTH, length: EIGHTH, pitch: PITCH.c4, velocity: VELOCITY.soft },
];

/** @hime5 fumx.test.midi-edges.overlapping-notes */
export const OVERLAPPING_NOTES: readonly NoteSpec[] = [
  { at: BEAT.first, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.medium },
  { at: BEAT.second, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.soft },
];

export const extremes = (): Uint8Array => fileOf(EXTREME_NOTES);

export const overlapping = (): Uint8Array => fileOf(OVERLAPPING_NOTES);
