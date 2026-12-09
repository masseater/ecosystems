import { Array as Arr, Option, Order, pipe } from "effect";
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

import type { From } from "#/from.ts";

/** @hime5 fumx.test.midi-to-fumx.ppq */
const PPQ = 960;

/** @hime5 fumx.test.midi-to-fumx.beats-per-bar */
const BEATS_PER_BAR = 4;

/** @hime5 fumx.test.midi-to-fumx.beats-per-half */
const BEATS_PER_HALF = 2;

/** @hime5 fumx.test.midi-to-fumx.beats-per-dotted-half */
const BEATS_PER_DOTTED_HALF = 3;

/** @hime5 fumx.test.midi-to-fumx.triplets-per-beat */
const TRIPLETS_PER_BEAT = 3;

/** @hime5 fumx.test.midi-to-fumx.eighths-per-beat */
const EIGHTHS_PER_BEAT = 2;

/** @hime5 fumx.test.midi-to-fumx.sixteenths-per-beat */
const SIXTEENTHS_PER_BEAT = 4;

/** @hime5 fumx.test.midi-to-fumx.bar */
const BAR = PPQ * BEATS_PER_BAR;

/** @hime5 fumx.test.midi-to-fumx.half */
const HALF = PPQ * BEATS_PER_HALF;

/** @hime5 fumx.test.midi-to-fumx.dotted-half */
const DOTTED_HALF = PPQ * BEATS_PER_DOTTED_HALF;

/** @hime5 fumx.test.midi-to-fumx.third */
const THIRD = PPQ / TRIPLETS_PER_BEAT;

/** @hime5 fumx.test.midi-to-fumx.eighth */
const EIGHTH = PPQ / EIGHTHS_PER_BEAT;

/** @hime5 fumx.test.midi-to-fumx.sixteenth */
const SIXTEENTH = PPQ / SIXTEENTHS_PER_BEAT;

/** @hime5 fumx.test.midi-to-fumx.tiny */
const TINY = 7;

/** @hime5 fumx.test.midi-to-fumx.bend-slide */
const BEND_SLIDE = 13;

/** @hime5 fumx.test.midi-to-fumx.piano-channel */
const PIANO_CHANNEL = 0;

/** @hime5 fumx.test.midi-to-fumx.strings-channel */
const STRINGS_CHANNEL = 1;

/** @hime5 fumx.test.midi-to-fumx.drum-channel */
const DRUM_CHANNEL = 9;

/** @hime5 fumx.test.midi-to-fumx.no-delay */
const NO_DELAY = 0;

/** @hime5 fumx.test.midi-to-fumx.origin */
const ORIGIN = 0;

/** @hime5 fumx.test.midi-to-fumx.next */
const NEXT = 1;

/** @hime5 fumx.test.midi-to-fumx.one-tick */
const ONE_TICK = 1;

/** @hime5 fumx.test.midi-to-fumx.zero-length */
const ZERO_LENGTH = 0;

/** @hime5 fumx.test.midi-to-fumx.rpn-bend */
const RPN_BEND = 0;

/** @hime5 fumx.test.midi-to-fumx.program */
const PROGRAM = { piano: 0, organ: 19, strings: 48 } as const;

/** @hime5 fumx.test.midi-to-fumx.cc */
const CC = { sustain: 64, rpnMsb: 101, rpnLsb: 100, data: 6, volume: 7, expression: 11 } as const;

/** @hime5 fumx.test.midi-to-fumx.pitch */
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

/** @hime5 fumx.test.midi-to-fumx.drum */
const DRUM = { kick: 36, snare: 38, hat: 42, crash: 49 } as const;

/** @hime5 fumx.test.midi-to-fumx.velocity */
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

/** @hime5 fumx.test.midi-to-fumx.release */
const RELEASE = { neutral: 64, soft: 30 } as const;

/** @hime5 fumx.test.midi-to-fumx.bend */
const BEND = { range: 12, center: 0, quarterUp: 4096, bottom: -8192 } as const;

/** @hime5 fumx.test.midi-to-fumx.pressure */
const PRESSURE = { channel: 33, key: 90 } as const;

/** @hime5 fumx.test.midi-to-fumx.level */
const LEVEL = { off: 0, on: 127, volume: 100, expression: 30 } as const;

/** @hime5 fumx.test.midi-to-fumx.tempo */
const TEMPO = { at120: 500_000, at150: 400_000, odd: 476_191 } as const;

/** @hime5 fumx.test.midi-to-fumx.meter */
const METER = {
  common: { numerator: 4, denominator: 4 },
  odd: { numerator: 7, denominator: 8 },
} as const;

/** @hime5 fumx.test.midi-to-fumx.clicks */
const CLICKS = 24;

/** @hime5 fumx.test.midi-to-fumx.thirty-seconds */
const THIRTY_SECONDS = 8;

type WithoutDelta<Event> = Event extends MidiEvent ? Omit<Event, "deltaTime"> : never;

/** @hime5 fumx.test.midi-to-fumx.event-body */
type EventBody = WithoutDelta<MidiEvent>;

/** @hime5 fumx.test.midi-to-fumx.at */
interface At {
  readonly at: number;
  readonly event: EventBody;
}

const byAt = Order.mapInput(Order.Number, (item: At) => item.at);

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

/** @hime5 fumx.test.midi-to-fumx.note-spec */
interface NoteSpec {
  readonly channel: number;
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
  readonly velocity: number;
  readonly release?: number;
}

const note: From<NoteSpec, readonly At[]> = ({ channel, at, length, pitch, velocity, release }) => [
  { at, event: { type: "noteOn", channel, noteNumber: pitch, velocity } },
  {
    at: at + length,
    event: { type: "noteOff", channel, noteNumber: pitch, velocity: release ?? RELEASE.neutral },
  },
];

const meta: From<readonly [number, EventBody], At> = ([at, event]) => ({ at, event });

/** @hime5 fumx.test.midi-to-fumx.signature */
interface Signature {
  readonly numerator: number;
  readonly denominator: number;
}

const timeSignature: From<Signature, EventBody> = ({ numerator, denominator }) => ({
  type: "timeSignature",
  meta: true,
  numerator,
  denominator,
  metronome: CLICKS,
  thirtyseconds: THIRTY_SECONDS,
});

/** @hime5 fumx.test.midi-to-fumx.conductor */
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

const pianoNote: From<Omit<NoteSpec, "channel">, readonly At[]> = (spec) =>
  note({ ...spec, channel: PIANO_CHANNEL });

/** @hime5 fumx.test.midi-to-fumx.piano-notes */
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

/** @hime5 fumx.test.midi-to-fumx.piano-controls */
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

/** @hime5 fumx.test.midi-to-fumx.strings */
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

const drumNote: From<Omit<NoteSpec, "channel">, readonly At[]> = (spec) =>
  note({ ...spec, channel: DRUM_CHANNEL });

/** @hime5 fumx.test.midi-to-fumx.drums */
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

const ended = (track: readonly At[]): MidiEvent[] => [
  ...relative(track),
  { deltaTime: NO_DELAY, meta: true, type: "endOfTrack" },
];

/** @hime5 fumx.test.midi-to-fumx.tracks */
const TRACKS: readonly (readonly At[])[] = [
  conductor,
  [...pianoNotes, ...pianoControls, ...strings],
  drums,
  [],
];

export const everyElement = (): Uint8Array => {
  const tracks = pipe(
    TRACKS,
    Arr.map((track) => ended(track)),
  );
  return Uint8Array.from(
    writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: PPQ }, tracks }),
  );
};
