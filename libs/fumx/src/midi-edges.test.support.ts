import { Array as Arr, Order, pipe } from "effect";
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

/** @hime5 fumx.test.midi-edges.ppq Ticks per quarter note written into the header of the generated MIDI files. */
const PPQ = 960;

/** @hime5 fumx.test.midi-edges.quintuplet Five notes squeezed into one beat, the tuplet the edge fixture uses to test uneven subdivisions. */
const QUINTUPLET = 5;

/** @hime5 fumx.test.midi-edges.fifth Tick length of one quintuplet note, a fifth of a beat. */
const FIFTH = PPQ / QUINTUPLET;

/** @hime5 fumx.test.midi-edges.count Small multipliers used to derive beat positions and lengths from the tick resolution. */
const COUNT = { two: 2, three: 3, four: 4, six: 6 } as const;

/** @hime5 fumx.test.midi-edges.eighth Tick length of an eighth note, half a beat. */
const EIGHTH = PPQ / COUNT.two;

/** @hime5 fumx.test.midi-edges.beat Tick offsets of the beats where the fixture notes start. */
const BEAT = { first: 0, second: PPQ, third: PPQ * COUNT.two, seventh: PPQ * COUNT.six } as const;

/** @hime5 fumx.test.midi-edges.fifths Tick offsets of the second, third and fourth quintuplet notes within a beat. */
const FIFTHS = {
  second: FIFTH * COUNT.two,
  third: FIFTH * COUNT.three,
  fourth: FIFTH * COUNT.four,
} as const;

/** @hime5 fumx.test.midi-edges.length Note durations in ticks spanning one, two and four beats. */
const LENGTH = { beat: PPQ, twoBeats: PPQ * COUNT.two, fourBeats: PPQ * COUNT.four } as const;

/** @hime5 fumx.test.midi-edges.waltz-bar Tick length of one 3/4 bar, where the fixture switches to the second meter. */
const WALTZ_BAR = PPQ * COUNT.three;

/** @hime5 fumx.test.midi-edges.channel MIDI channel every fixture note plays on. */
const CHANNEL = 0;

/** @hime5 fumx.test.midi-edges.release Release velocity written on every note-off event. */
const RELEASE = 64;

/** @hime5 fumx.test.midi-edges.tempo-120 Microseconds per beat for a tempo of 120 BPM in the conductor track. */
const TEMPO_120 = 500_000;

/** @hime5 fumx.test.midi-edges.clicks MIDI clocks per metronome click written into the time signature events. */
const CLICKS = 24;

/** @hime5 fumx.test.midi-edges.thirty-seconds Thirty-second notes per quarter note written into the time signature events. */
const THIRTY_SECONDS = 8;

/** @hime5 fumx.test.midi-edges.no-delay Zero delta time for events that happen at the same tick as the previous one. */
const NO_DELAY = 0;

/** @hime5 fumx.test.midi-edges.format Standard MIDI file format 1, with a conductor track followed by note tracks. */
const FORMAT = 1;

/** @hime5 fumx.test.midi-edges.pitch MIDI note numbers used by the fixtures, including the lowest and highest the format allows. */
const PITCH = { lowest: 0, c4: 60, d4: 62, e4: 64, f4: 65, g4: 67, c5: 72, highest: 127 } as const;

/** @hime5 fumx.test.midi-edges.velocity Note-on velocities used by the fixtures, including the quietest and loudest the format allows. */
const VELOCITY = { quietest: 1, soft: 70, medium: 90, warm: 80, loudest: 127 } as const;

/** @hime5 fumx.test.midi-edges.meter Time signatures the conductor track switches between, a 3/4 waltz then a 6/8 jig. */
const METER = {
  waltz: { numerator: 3, denominator: 4 },
  jig: { numerator: 6, denominator: 8 },
} as const;

type EventBody = MidiEvent extends infer Event
  ? Event extends MidiEvent
    ? Omit<Event, "deltaTime">
    : never
  : never;

interface At {
  readonly at: number;
  readonly event: EventBody;
}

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

/** @hime5 fumx.test.midi-edges.conductor Conductor track with the track name, the waltz meter, the tempo and the switch to the jig meter. */
const conductor: readonly At[] = [
  { at: BEAT.first, event: { type: "trackName", meta: true, text: "Edges" } },
  meterAt(BEAT.first, METER.waltz),
  { at: BEAT.first, event: { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO_120 } },
  meterAt(WALTZ_BAR, METER.jig),
];

/** @hime5 fumx.test.midi-edges.end End-of-track meta event appended to every track. */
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

/** @hime5 fumx.test.midi-edges.extreme-notes Notes at the pitch and velocity limits, a quintuplet run, a long note and repeated eighths, to check the reader at its edges. */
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

/** @hime5 fumx.test.midi-edges.overlapping-notes Two notes of the same pitch where the second starts before the first ends, to check how overlaps are read. */
export const OVERLAPPING_NOTES: readonly NoteSpec[] = [
  { at: BEAT.first, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.medium },
  { at: BEAT.second, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.soft },
];

export const extremes = (): Uint8Array => fileOf(EXTREME_NOTES);

export const overlapping = (): Uint8Array => fileOf(OVERLAPPING_NOTES);
