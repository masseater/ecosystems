import { Array as Arr, Order, pipe } from "effect";
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

/**
 * Ticks per quarter note written into the header of the generated MIDI files.
 * @hime5 fumx.test.midi-edges.ppq
 */
const PPQ = 960;

/**
 * Five notes squeezed into one beat, the tuplet the edge fixture uses to test uneven subdivisions.
 * @hime5 fumx.test.midi-edges.quintuplet
 */
const QUINTUPLET = 5;

/**
 * Tick length of one quintuplet note, a fifth of a beat.
 * @hime5 fumx.test.midi-edges.fifth
 */
const FIFTH = PPQ / QUINTUPLET;

/**
 * Small multipliers used to derive beat positions and lengths from the tick resolution.
 * @hime5 fumx.test.midi-edges.count
 */
const COUNT = { two: 2, three: 3, four: 4, six: 6 } as const;

/**
 * Tick length of an eighth note, half a beat.
 * @hime5 fumx.test.midi-edges.eighth
 */
const EIGHTH = PPQ / COUNT.two;

/**
 * Tick offsets of the beats where the fixture notes start.
 * @hime5 fumx.test.midi-edges.beat
 */
const BEAT = { first: 0, second: PPQ, third: PPQ * COUNT.two, seventh: PPQ * COUNT.six } as const;

/**
 * Tick offsets of the second, third and fourth quintuplet notes within a beat.
 * @hime5 fumx.test.midi-edges.fifths
 */
const FIFTHS = {
  second: FIFTH * COUNT.two,
  third: FIFTH * COUNT.three,
  fourth: FIFTH * COUNT.four,
} as const;

/**
 * Note durations in ticks spanning one, two and four beats.
 * @hime5 fumx.test.midi-edges.length
 */
const LENGTH = { beat: PPQ, twoBeats: PPQ * COUNT.two, fourBeats: PPQ * COUNT.four } as const;

/**
 * Tick length of one 3/4 bar, where the fixture switches to the second meter.
 * @hime5 fumx.test.midi-edges.waltz-bar
 */
const WALTZ_BAR = PPQ * COUNT.three;

/**
 * MIDI channel every fixture note plays on.
 * @hime5 fumx.test.midi-edges.channel
 */
const CHANNEL = 0;

/**
 * Release velocity written on every note-off event.
 * @hime5 fumx.test.midi-edges.release
 */
const RELEASE = 64;

/**
 * Microseconds per beat for a tempo of 120 BPM in the conductor track.
 * @hime5 fumx.test.midi-edges.tempo-120
 */
const TEMPO_120 = 500_000;

/**
 * MIDI clocks per metronome click written into the time signature events.
 * @hime5 fumx.test.midi-edges.clicks
 */
const CLICKS = 24;

/**
 * Thirty-second notes per quarter note written into the time signature events.
 * @hime5 fumx.test.midi-edges.thirty-seconds
 */
const THIRTY_SECONDS = 8;

/**
 * Zero delta time for events that happen at the same tick as the previous one.
 * @hime5 fumx.test.midi-edges.no-delay
 */
const NO_DELAY = 0;

/**
 * Standard MIDI file format 1, with a conductor track followed by note tracks.
 * @hime5 fumx.test.midi-edges.format
 */
const FORMAT = 1;

/**
 * MIDI note numbers used by the fixtures, including the lowest and highest the format allows.
 * @hime5 fumx.test.midi-edges.pitch
 */
const PITCH = { lowest: 0, c4: 60, d4: 62, e4: 64, f4: 65, g4: 67, c5: 72, highest: 127 } as const;

/**
 * Note-on velocities used by the fixtures, including the quietest and loudest the format allows.
 * @hime5 fumx.test.midi-edges.velocity
 */
const VELOCITY = { quietest: 1, soft: 70, medium: 90, warm: 80, loudest: 127 } as const;

/**
 * Time signatures the conductor track switches between, a 3/4 waltz then a 6/8 jig.
 * @hime5 fumx.test.midi-edges.meter
 */
const METER = {
  waltz: { numerator: 3, denominator: 4 },
  jig: { numerator: 6, denominator: 8 },
} as const;

/** A MIDI event without its delta time, so events can be placed at absolute ticks first. */
type EventBody = MidiEvent extends infer Event
  ? Event extends MidiEvent
    ? Omit<Event, "deltaTime">
    : never
  : never;

/** A MIDI event placed at an absolute tick before delta times are computed. */
interface At {
  readonly at: number;
  readonly event: EventBody;
}

/** Start, duration, pitch and velocity of one note to write into a fixture file. */
export interface NoteSpec {
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
  readonly velocity: number;
}

/** Orders placed events by their absolute tick. */
const byAt = Order.mapInput(Order.Number, (item: At) => item.at);

/**
 * Sorts placed events by tick and converts them into events with delta times relative to the
 * previous one.
 */
const relative = (events: readonly At[]): readonly MidiEvent[] =>
  pipe(
    Arr.sort(events, byAt),
    Arr.mapAccum(NO_DELAY, (previous, item): readonly [number, MidiEvent] => [
      item.at,
      { deltaTime: item.at - previous, ...item.event },
    ]),
    ([, events_]) => events_,
  );

/** Expands one note into its note-on and note-off events at absolute ticks. */
const noteOf = ({ at, length, pitch, velocity }: NoteSpec): readonly At[] => [
  { at, event: { type: "noteOn", channel: CHANNEL, noteNumber: pitch, velocity } },
  {
    at: at + length,
    event: { type: "noteOff", channel: CHANNEL, noteNumber: pitch, velocity: RELEASE },
  },
];

/** Places a time signature event at a tick. */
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

/**
 * Conductor track with the track name, the waltz meter, the tempo and the switch to the jig meter.
 * @hime5 fumx.test.midi-edges.conductor
 */
const conductor: readonly At[] = [
  { at: BEAT.first, event: { type: "trackName", meta: true, text: "Edges" } },
  meterAt(BEAT.first, METER.waltz),
  { at: BEAT.first, event: { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO_120 } },
  meterAt(WALTZ_BAR, METER.jig),
];

/**
 * End-of-track meta event appended to every track.
 * @hime5 fumx.test.midi-edges.end
 */
const END: MidiEvent = { deltaTime: NO_DELAY, meta: true, type: "endOfTrack" };

/** Encodes the conductor track and one note track into the bytes of a standard MIDI file. */
const fileOf = (notes: readonly NoteSpec[]): Uint8Array => {
  const tracks = pipe(
    [conductor, pipe(notes, Arr.flatMap(noteOf))],
    Arr.map((track): MidiEvent[] => Arr.append(relative(track), END)),
  );
  return Uint8Array.from(
    writeMidi({ header: { format: FORMAT, numTracks: tracks.length, ticksPerBeat: PPQ }, tracks }),
  );
};

/**
 * Notes at the pitch and velocity limits, a quintuplet run, a long note and repeated eighths, to
 * check the reader at its edges.
 * @hime5 fumx.test.midi-edges.extreme-notes
 */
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

/**
 * Two notes of the same pitch where the second starts before the first ends, to check how overlaps
 * are read.
 * @hime5 fumx.test.midi-edges.overlapping-notes
 */
export const OVERLAPPING_NOTES: readonly NoteSpec[] = [
  { at: BEAT.first, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.medium },
  { at: BEAT.second, length: LENGTH.twoBeats, pitch: PITCH.c4, velocity: VELOCITY.soft },
];

/** MIDI file bytes holding the notes at the pitch, velocity and timing limits. */
export const extremes = (): Uint8Array => fileOf(EXTREME_NOTES);

/** MIDI file bytes holding two overlapping notes of the same pitch. */
export const overlapping = (): Uint8Array => fileOf(OVERLAPPING_NOTES);
