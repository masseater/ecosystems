import { Array as Arr, Option, Order, pipe } from "effect";
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

import type { From } from "#/from.ts";

/**
 * Ticks per quarter note of the generated MIDI file.
 * @hime5 fumx.test.midi-to-fumx.ppq
 */
const PPQ = 960;

/**
 * Quarter-note counts of a whole bar, a half note and a dotted half note.
 * @hime5 fumx.test.midi-to-fumx.beats
 */
const BEATS = { bar: 4, half: 2, dottedHalf: 3 } as const;

/**
 * Subdivisions of one quarter note into triplets, eighths and sixteenths.
 * @hime5 fumx.test.midi-to-fumx.per-beat
 */
const PER_BEAT = { triplet: 3, eighths: 2, sixteenths: 4 } as const;

/**
 * Length of one 4/4 bar in ticks.
 * @hime5 fumx.test.midi-to-fumx.bar
 */
const BAR = PPQ * BEATS.bar;

/**
 * Length of a half note in ticks.
 * @hime5 fumx.test.midi-to-fumx.half
 */
const HALF = PPQ * BEATS.half;

/**
 * Length of a dotted half note in ticks.
 * @hime5 fumx.test.midi-to-fumx.dotted-half
 */
const DOTTED_HALF = PPQ * BEATS.dottedHalf;

/**
 * Length of one quarter-note triplet in ticks.
 * @hime5 fumx.test.midi-to-fumx.third
 */
const THIRD = PPQ / PER_BEAT.triplet;

/**
 * Length of an eighth note in ticks.
 * @hime5 fumx.test.midi-to-fumx.eighth
 */
const EIGHTH = PPQ / PER_BEAT.eighths;

/**
 * Length of a sixteenth note in ticks, used for drum hits.
 * @hime5 fumx.test.midi-to-fumx.sixteenth
 */
const SIXTEENTH = PPQ / PER_BEAT.sixteenths;

/**
 * Odd short note length that does not fit any grid, to exercise quantizing.
 * @hime5 fumx.test.midi-to-fumx.tiny
 */
const TINY = 7;

/**
 * Ticks between two pitch bends that form a slide.
 * @hime5 fumx.test.midi-to-fumx.bend-slide
 */
const BEND_SLIDE = 13;

/**
 * MIDI channel the piano part plays on.
 * @hime5 fumx.test.midi-to-fumx.piano-channel
 */
const PIANO_CHANNEL = 0;

/**
 * MIDI channel the strings part plays on.
 * @hime5 fumx.test.midi-to-fumx.strings-channel
 */
const STRINGS_CHANNEL = 1;

/**
 * General MIDI percussion channel, counted from zero.
 * @hime5 fumx.test.midi-to-fumx.drum-channel
 */
const DRUM_CHANNEL = 9;

/**
 * Delta time of the end-of-track event placed right after the last event.
 * @hime5 fumx.test.midi-to-fumx.no-delay
 */
const NO_DELAY = 0;

/**
 * Tick at the start of the song.
 * @hime5 fumx.test.midi-to-fumx.origin
 */
const ORIGIN = 0;

/**
 * Step back to the preceding event when computing delta times.
 * @hime5 fumx.test.midi-to-fumx.next
 */
const NEXT = 1;

/**
 * Smallest offset, used to release the sustain pedal just before a bar line.
 * @hime5 fumx.test.midi-to-fumx.one-tick
 */
const ONE_TICK = 1;

/**
 * Duration of a note whose release falls on its own start.
 * @hime5 fumx.test.midi-to-fumx.zero-length
 */
const ZERO_LENGTH = 0;

/**
 * Registered parameter number selecting pitch bend range.
 * @hime5 fumx.test.midi-to-fumx.rpn-bend
 */
const RPN_BEND = 0;

/**
 * General MIDI program numbers for piano, organ and strings.
 * @hime5 fumx.test.midi-to-fumx.program
 */
const PROGRAM = { piano: 0, organ: 19, strings: 48 } as const;

/**
 * Controller numbers for sustain, RPN selection, data entry, volume and expression.
 * @hime5 fumx.test.midi-to-fumx.cc
 */
const CC = { sustain: 64, rpnMsb: 101, rpnLsb: 100, data: 6, volume: 7, expression: 11 } as const;

/**
 * MIDI note numbers of the pitches the fixture melody and bass use.
 * @hime5 fumx.test.midi-to-fumx.pitch
 */
const PITCH = {
  c2: 36,
  g2: 43,
  c3: 48,
  d3: 50,
  g3: 55,
  c4: 60,
  d4: 62,
  e4: 64,
  f4: 65,
  g4: 67,
  c5: 72,
} as const;

/**
 * General MIDI percussion key numbers for kick, snare, hi-hat and crash.
 * @hime5 fumx.test.midi-to-fumx.drum
 */
const DRUM = { kick: 36, snare: 38, hat: 42, crash: 49 } as const;

/**
 * Graded note-on strengths, from full to faint, so each dynamic maps differently.
 * @hime5 fumx.test.midi-to-fumx.velocity
 */
const VELOCITY = {
  full: 127,
  loud: 120,
  firm: 110,
  strong: 100,
  medium: 90,
  warm: 80,
  soft: 70,
  gentle: 64,
  quiet: 60,
  low: 50,
  faint: 40,
} as const;

/**
 * Note-off velocities: the default and a soft release.
 * @hime5 fumx.test.midi-to-fumx.release
 */
const RELEASE = { neutral: 64, soft: 30 } as const;

/**
 * Pitch bend range in semitones and bend values at center, a quarter up and the bottom.
 * @hime5 fumx.test.midi-to-fumx.bend
 */
const BEND = { range: 12, center: 0, quarterUp: 4096, bottom: -8192 } as const;

/**
 * Aftertouch amounts for channel pressure and polyphonic key pressure.
 * @hime5 fumx.test.midi-to-fumx.pressure
 */
const PRESSURE = { channel: 33, key: 90 } as const;

/**
 * Controller values for pedal off and on, channel volume and expression.
 * @hime5 fumx.test.midi-to-fumx.level
 */
const LEVEL = { off: 0, on: 127, volume: 100, expression: 30 } as const;

/**
 * Microseconds per beat for 120 BPM, 150 BPM and a tempo that rounds unevenly.
 * @hime5 fumx.test.midi-to-fumx.tempo
 */
const TEMPO = { at120: 500_000, at150: 400_000, odd: 476_191 } as const;

/**
 * Time signatures for common time and an odd 7/8 section.
 * @hime5 fumx.test.midi-to-fumx.meter
 */
const METER = {
  common: { numerator: 4, denominator: 4 },
  odd: { numerator: 7, denominator: 8 },
} as const;

/**
 * MIDI clocks per metronome click written into time signature events.
 * @hime5 fumx.test.midi-to-fumx.clicks
 */
const CLICKS = 24;

/**
 * Thirty-second notes per quarter note written into time signature events.
 * @hime5 fumx.test.midi-to-fumx.thirty-seconds
 */
const THIRTY_SECONDS = 8;

/** A MIDI event shape with its delta time removed, so events can be placed at absolute ticks. */
type WithoutDelta<Event> = Event extends MidiEvent ? Omit<Event, "deltaTime"> : never;

/** Any MIDI event without its delta time. */
type EventBody = WithoutDelta<MidiEvent>;

/** A MIDI event placed at an absolute tick. */
interface At {
  readonly at: number;
  readonly event: EventBody;
}

/** Orders placed events by their absolute tick. */
const byAt = Order.mapInput(Order.Number, (item: At) => item.at);

/** Sorts placed events and converts their absolute ticks into delta times. */
const relative: From<readonly At[], readonly MidiEvent[]> = (events) => {
  const sorted = Arr.sort(events, byAt);
  return pipe(
    sorted,
    Arr.map((item, index): MidiEvent => {
      const previous = pipe(
        Arr.get(sorted, index - NEXT),
        Option.match({ onNone: () => ORIGIN, onSome: (before) => before.at }),
      );
      return { deltaTime: item.at - previous, ...item.event };
    }),
  );
};

/** Channel, start, duration, pitch, velocity and optional release of one fixture note. */
interface NoteSpec {
  readonly channel: number;
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
  readonly velocity: number;
  readonly release?: number;
}

/** Expands a note spec into its note-on and note-off events. */
const note: From<NoteSpec, readonly At[]> = ({ channel, at, length, pitch, velocity, release }) => [
  { at, event: { type: "noteOn", channel, noteNumber: pitch, velocity } },
  {
    at: at + length,
    event: { type: "noteOff", channel, noteNumber: pitch, velocity: release ?? RELEASE.neutral },
  },
];

/** Pairs a tick with an event to place it. */
const meta: From<readonly [number, EventBody], At> = ([at, event]) => ({ at, event });

/** Numerator and denominator of a meter. */
interface Signature {
  readonly numerator: number;
  readonly denominator: number;
}

/** Builds a time signature meta event with the standard metronome settings. */
const timeSignature: From<Signature, EventBody> = ({ numerator, denominator }) => ({
  type: "timeSignature",
  meta: true,
  numerator,
  denominator,
  metronome: CLICKS,
  thirtyseconds: THIRTY_SECONDS,
});

/**
 * Conductor track with the song name, meter and tempo changes and section markers.
 * @hime5 fumx.test.midi-to-fumx.conductor
 */
const conductor: readonly At[] = pipe(
  [
    [ORIGIN, { type: "trackName", meta: true, text: "Every Element" }],
    [ORIGIN, timeSignature(METER.common)],
    [ORIGIN, { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO.at120 }],
    [ORIGIN, { type: "marker", meta: true, text: "Intro" }],
    [BAR + HALF, { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO.at150 }],
    [BAR + BAR, timeSignature(METER.odd)],
    [BAR + BAR, { type: "setTempo", meta: true, microsecondsPerBeat: TEMPO.odd }],
    [BAR + BAR, { type: "marker", meta: true, text: 'Odd "meter"' }],
  ] as const,
  Arr.map((entry) => meta(entry)),
);

/** Places a fixture note on the piano channel. */
const pianoNote: From<Omit<NoteSpec, "channel">, readonly At[]> = (spec) =>
  note({ ...spec, channel: PIANO_CHANNEL });

/**
 * Piano chords, triplets, an off-grid note and a zero-length note covering every note shape.
 * @hime5 fumx.test.midi-to-fumx.piano-notes
 */
const pianoNotes: readonly At[] = pipe(
  [
    { at: ORIGIN, length: HALF, pitch: PITCH.c4, velocity: VELOCITY.strong },
    { at: ORIGIN, length: HALF, pitch: PITCH.e4, velocity: VELOCITY.strong },
    { at: ORIGIN, length: HALF, pitch: PITCH.g4, velocity: VELOCITY.medium },
    { at: PPQ, length: BAR, pitch: PITCH.c5, velocity: VELOCITY.warm, release: RELEASE.soft },
    { at: HALF, length: THIRD, pitch: PITCH.d4, velocity: VELOCITY.full },
    { at: HALF + THIRD, length: THIRD, pitch: PITCH.e4, velocity: VELOCITY.full },
    { at: HALF + THIRD + THIRD, length: THIRD, pitch: PITCH.f4, velocity: VELOCITY.full },
    { at: BAR + PPQ, length: TINY, pitch: PITCH.c3, velocity: VELOCITY.soft },
    { at: BAR + DOTTED_HALF, length: DOTTED_HALF, pitch: PITCH.d3, velocity: VELOCITY.quiet },
    { at: BAR + BAR, length: ZERO_LENGTH, pitch: PITCH.g3, velocity: VELOCITY.faint },
  ],
  Arr.flatMap((spec) => pianoNote(spec)),
);

/**
 * Piano program changes, bend range setup, pedal, bends, aftertouch and a lyric.
 * @hime5 fumx.test.midi-to-fumx.piano-controls
 */
const pianoControls: readonly At[] = pipe(
  [
    [ORIGIN, { type: "trackName", meta: true, text: "Grand Piano" }],
    [ORIGIN, { type: "programChange", channel: PIANO_CHANNEL, programNumber: PROGRAM.piano }],
    [
      ORIGIN,
      { type: "controller", channel: PIANO_CHANNEL, controllerType: CC.rpnMsb, value: RPN_BEND },
    ],
    [
      ORIGIN,
      { type: "controller", channel: PIANO_CHANNEL, controllerType: CC.rpnLsb, value: RPN_BEND },
    ],
    [
      ORIGIN,
      { type: "controller", channel: PIANO_CHANNEL, controllerType: CC.data, value: BEND.range },
    ],
    [
      DOTTED_HALF,
      {
        type: "noteAftertouch",
        channel: PIANO_CHANNEL,
        noteNumber: PITCH.c5,
        amount: PRESSURE.key,
      },
    ],
    [BAR + DOTTED_HALF, { type: "lyrics", meta: true, text: "la" }],
    [
      EIGHTH,
      { type: "controller", channel: PIANO_CHANNEL, controllerType: CC.sustain, value: LEVEL.on },
    ],
    [
      BAR - ONE_TICK,
      { type: "controller", channel: PIANO_CHANNEL, controllerType: CC.sustain, value: LEVEL.off },
    ],
    [PPQ, { type: "pitchBend", channel: PIANO_CHANNEL, value: BEND.quarterUp }],
    [PPQ + BEND_SLIDE, { type: "pitchBend", channel: PIANO_CHANNEL, value: BEND.bottom }],
    [BAR, { type: "pitchBend", channel: PIANO_CHANNEL, value: BEND.center }],
    [DOTTED_HALF, { type: "channelAftertouch", channel: PIANO_CHANNEL, amount: PRESSURE.channel }],
    [BAR + HALF, { type: "programChange", channel: PIANO_CHANNEL, programNumber: PROGRAM.organ }],
  ] as const,
  Arr.map((entry) => meta(entry)),
);

/**
 * Sustained strings note with volume and expression controllers, sharing the piano track.
 * @hime5 fumx.test.midi-to-fumx.strings
 */
const strings: readonly At[] = [
  meta([
    ORIGIN,
    { type: "programChange", channel: STRINGS_CHANNEL, programNumber: PROGRAM.strings },
  ]),
  ...note({
    channel: STRINGS_CHANNEL,
    at: 0,
    length: BAR + BAR + PPQ,
    pitch: PITCH.g2,
    velocity: VELOCITY.gentle,
  }),
  meta([
    ORIGIN,
    {
      type: "controller",
      channel: STRINGS_CHANNEL,
      controllerType: CC.volume,
      value: LEVEL.volume,
    },
  ]),
  meta([
    BAR,
    {
      type: "controller",
      channel: STRINGS_CHANNEL,
      controllerType: CC.expression,
      value: LEVEL.expression,
    },
  ]),
];

/** Places a fixture hit on the percussion channel. */
const drumNote: From<Omit<NoteSpec, "channel">, readonly At[]> = (spec) =>
  note({ ...spec, channel: DRUM_CHANNEL });

/**
 * Drum track with kick, hi-hat, doubled snare and a crash.
 * @hime5 fumx.test.midi-to-fumx.drums
 */
const drums: readonly At[] = [
  meta([ORIGIN, { type: "trackName", meta: true, text: "Drums" }]),
  ...pipe(
    [
      { at: ORIGIN, length: SIXTEENTH, pitch: DRUM.kick, velocity: VELOCITY.loud },
      { at: ORIGIN, length: SIXTEENTH, pitch: DRUM.hat, velocity: VELOCITY.soft },
      { at: PPQ, length: SIXTEENTH, pitch: DRUM.snare, velocity: VELOCITY.firm },
      { at: PPQ, length: SIXTEENTH, pitch: DRUM.snare, velocity: VELOCITY.low },
      { at: BAR - EIGHTH, length: PPQ, pitch: DRUM.crash, velocity: VELOCITY.full },
      { at: BAR + BAR, length: SIXTEENTH, pitch: DRUM.kick, velocity: VELOCITY.full },
    ],
    Arr.flatMap((spec) => drumNote(spec)),
  ),
];

/** Converts a track to delta-timed events and closes it with an end-of-track event. */
const ended = (track: readonly At[]): MidiEvent[] => [
  ...relative(track),
  { deltaTime: NO_DELAY, meta: true, type: "endOfTrack" },
];

/**
 * Conductor, melodic, drum and empty tracks of the fixture file.
 * @hime5 fumx.test.midi-to-fumx.tracks
 */
const TRACKS: readonly (readonly At[])[] = [
  conductor,
  [...pianoNotes, ...pianoControls, ...strings],
  drums,
  [],
];

/** Encodes a format 1 MIDI file holding every kind of event the converter handles. */
export const everyElement = (): Uint8Array => {
  const tracks = pipe(
    TRACKS,
    Arr.map((track) => ended(track)),
  );
  return Uint8Array.from(
    writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: PPQ }, tracks }),
  );
};
