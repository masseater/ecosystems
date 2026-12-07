import { Array as Arr, Match, Option, Record as Rec, pipe } from "effect";

import type { From } from "#/from.ts";
import { sortedNotes } from "#/timeline/index.ts";
import type { TimelineControl, TimelineNote } from "#/timeline/index.ts";

import type { ChannelEvent, PlacedEvent } from "./placed.ts";

/**
 * Zero, used as the note-on velocity that MIDI treats as a note-off and as the empty bend cents.
 * @hime5 fumx.channel.none
 */
const NONE = 0;

/**
 * Step from one item to the next, used to drop the oldest open note.
 * @hime5 fumx.channel.next
 */
const NEXT = 1;

/**
 * Release velocity given when a note-off carries none or a note never ends, the MIDI middle value.
 * @hime5 fumx.channel.default-release
 */
const DEFAULT_RELEASE = 64;

/**
 * Pitch bend range in semitones that General MIDI assumes until an RPN sets another.
 * @hime5 fumx.channel.default-bend-range
 */
const DEFAULT_BEND_RANGE = 2;

/**
 * Cents in a semitone, for adding the fine part of the bend range.
 * @hime5 fumx.channel.cents-per-semitone
 */
const CENTS_PER_SEMITONE = 100;

/**
 * Half the 14-bit pitch bend span, the raw value that means a full bend in one direction.
 * @hime5 fumx.channel.bend-half
 */
const BEND_HALF = 8192;

/**
 * Controller number that selects the high byte of a registered parameter.
 * @hime5 fumx.channel.rpn-msb
 */
const RPN_MSB = 101;

/**
 * Controller number that selects the low byte of a registered parameter.
 * @hime5 fumx.channel.rpn-lsb
 */
const RPN_LSB = 100;

/**
 * Controller number of data entry coarse, which sets the selected parameter in whole units.
 * @hime5 fumx.channel.data-msb
 */
const DATA_MSB = 6;

/**
 * Controller number of data entry fine, which sets the selected parameter's fine part.
 * @hime5 fumx.channel.data-lsb
 */
const DATA_LSB = 38;

/**
 * Registered parameter number of the pitch bend sensitivity.
 * @hime5 fumx.channel.pitch-bend-rpn
 */
const PITCH_BEND_RPN = 0;

/**
 * Value of an RPN byte before any is selected, which MIDI uses to mean no parameter.
 * @hime5 fumx.channel.unset
 */
const UNSET = 127;

/** The start or end of a note at a tick, with its velocity. */
interface Edge {
  readonly tick: number;
  readonly on: boolean;
  readonly velocity: number;
}

/** A note start or end together with the key it belongs to. */
type PitchEdge = readonly [number, Edge];

/**
 * Reads a note-on or note-off as a start or end on its key, treating a zero-velocity note-on as an
 * end.
 */
const edgeOf: From<PlacedEvent, Option.Option<PitchEdge>> = ({ tick, event }) =>
  Match.value(event).pipe(
    Match.when({ type: "noteOn" }, (on): Option.Option<PitchEdge> =>
      Option.some([on.noteNumber, { tick, on: on.velocity > NONE, velocity: on.velocity }]),
    ),
    Match.when({ type: "noteOff" }, (off): Option.Option<PitchEdge> =>
      Option.some([off.noteNumber, { tick, on: false, velocity: off.velocity }]),
    ),
    Match.orElse(() => Option.none<PitchEdge>()),
  );

/** Notes started on one key but not yet ended, and the notes already completed. */
interface Pairing {
  readonly open: readonly Edge[];
  readonly notes: readonly TimelineNote[];
}

/** Release velocity of a note-off, falling back to the middle value when it carries none. */
const releaseOf: From<Edge, number> = (edge) => {
  if (edge.velocity === NONE) {
    return DEFAULT_RELEASE;
  }
  return edge.velocity;
};

/**
 * State before any edge on a key, with nothing open or completed.
 * @hime5 fumx.channel.start-pairing
 */
const START_PAIRING: Pairing = { open: [], notes: [] };

/** Opens a note on a start, or closes the oldest open note on that key at an end. */
const pairStep =
  (midi: number) =>
  (pairing: Pairing, edge: Edge): Pairing => {
    if (edge.on) {
      return { ...pairing, open: [...pairing.open, edge] };
    }
    return Option.match(Arr.head(pairing.open), {
      onNone: () => pairing,
      onSome: (started) => ({
        open: Arr.drop(pairing.open, NEXT),
        notes: [
          ...pairing.notes,
          {
            tick: started.tick,
            end: edge.tick,
            midi,
            velocity: started.velocity,
            release: releaseOf(edge),
          },
        ],
      }),
    });
  };

/**
 * Pairs the starts and ends on one key into notes, ending any still sounding at the end of the
 * song.
 */
const pairedOf =
  (end: number): From<readonly PitchEdge[], readonly TimelineNote[]> =>
  (edges) => {
    const midi = pipe(
      Arr.head(edges),
      Option.match({ onNone: () => NONE, onSome: ([pitch]) => pitch }),
    );
    const steps = pipe(
      edges,
      Arr.map(([, edge]) => edge),
    );
    const paired = Arr.reduce(steps, START_PAIRING, pairStep(midi));
    const unended = pipe(
      paired.open,
      Arr.map((started) => ({
        tick: started.tick,
        end,
        midi,
        velocity: started.velocity,
        release: DEFAULT_RELEASE,
      })),
    );
    return [...paired.notes, ...unended];
  };

/** Collects the notes a channel plays, pairing starts and ends key by key, in song order. */
const notesOf =
  (end: number): From<readonly PlacedEvent[], readonly TimelineNote[]> =>
  (events) => {
    const notes = pipe(
      events,
      Arr.map(edgeOf),
      Arr.getSomes,
      Arr.groupBy(([midi]) => String(midi)),
      Rec.values,
      Arr.flatMap(pairedOf(end)),
    );
    return sortedNotes(notes);
  };

/** Registered parameter selection and pitch bend range a channel has set so far. */
interface Rpn {
  readonly msb: number;
  readonly lsb: number;
  readonly semitones: number;
  readonly cents: number;
}

/**
 * Channel state before any RPN message, with no parameter selected and the General MIDI bend range.
 * @hime5 fumx.channel.start-rpn
 */
const START_RPN: Rpn = { msb: UNSET, lsb: UNSET, semitones: DEFAULT_BEND_RANGE, cents: NONE };

/** Tells whether the selected registered parameter is the pitch bend sensitivity. */
const isBendRange: From<Rpn, boolean> = (rpn) =>
  rpn.msb === PITCH_BEND_RPN && rpn.lsb === PITCH_BEND_RPN;

/** A control change message on a channel. */
type ControllerEvent = Extract<ChannelEvent, { readonly type: "controller" }>;

/** Updates the selected parameter or bend range after a control change. */
const rpnAfter =
  (rpn: Rpn): From<ControllerEvent, Rpn> =>
  ({ controllerType, value }) => {
    if (controllerType === RPN_MSB) {
      return { ...rpn, msb: value };
    }
    if (controllerType === RPN_LSB) {
      return { ...rpn, lsb: value };
    }
    if (isBendRange(rpn) && controllerType === DATA_MSB) {
      return { ...rpn, semitones: value };
    }
    if (isBendRange(rpn) && controllerType === DATA_LSB) {
      return { ...rpn, cents: value };
    }
    return rpn;
  };

/** Updates the channel's RPN state after an event, ignoring anything but control changes. */
const rpnStep: From<readonly [Rpn, PlacedEvent], Rpn> = ([rpn, { event }]) => {
  if (event.type !== "controller") {
    return rpn;
  }
  return rpnAfter(rpn)(event);
};

/**
 * Reads a controller, program, pressure or bend event as a control change, scaling bend to
 * semitones with the current range.
 */
const controlOf: From<readonly [PlacedEvent, Rpn], Option.Option<TimelineControl>> = ([
  { tick, event },
  rpn,
]) =>
  Match.value(event).pipe(
    Match.when({ type: "controller" }, (cc) =>
      Option.some<TimelineControl>({
        tick,
        controller: { kind: "cc", number: cc.controllerType },
        value: cc.value,
      }),
    ),
    Match.when({ type: "programChange" }, (change) =>
      Option.some<TimelineControl>({
        tick,
        controller: { kind: "program" },
        value: change.programNumber,
      }),
    ),
    Match.when({ type: "channelAftertouch" }, (pressure) =>
      Option.some<TimelineControl>({
        tick,
        controller: { kind: "pressure", midi: Option.none() },
        value: pressure.amount,
      }),
    ),
    Match.when({ type: "noteAftertouch" }, (pressure) =>
      Option.some<TimelineControl>({
        tick,
        controller: { kind: "pressure", midi: Option.some(pressure.noteNumber) },
        value: pressure.amount,
      }),
    ),
    Match.when({ type: "pitchBend" }, (bend) =>
      Option.some<TimelineControl>({
        tick,
        controller: { kind: "bend" },
        value: (bend.value * (rpn.semitones + rpn.cents / CENTS_PER_SEMITONE)) / BEND_HALF,
      }),
    ),
    Match.orElse(() => Option.none<TimelineControl>()),
  );

/** Collects the control changes of a channel, tracking the bend range set before each. */
const controlsOf: From<readonly PlacedEvent[], readonly TimelineControl[]> = (events) =>
  pipe(
    Arr.zip(
      events,
      Arr.scan(events, START_RPN, (rpn, placed) => rpnStep([rpn, placed])),
    ),
    Arr.map(controlOf),
    Arr.getSomes,
  );

/** What one MIDI channel plays: its notes, control changes and starting program. */
export interface ChannelRead {
  readonly channel: number;
  readonly notes: readonly TimelineNote[];
  readonly controls: readonly TimelineControl[];
  readonly program: Option.Option<number>;
}

/** Tells whether a control change selects a program. */
const isProgram: From<TimelineControl, boolean> = (control) =>
  control.controller.kind === "program";

/**
 * Finds the program change that sets the channel's instrument, one that comes no later than its
 * first note.
 */
const initialProgramOf: From<Omit<ChannelRead, "program">, Option.Option<TimelineControl>> = (
  read,
) =>
  pipe(
    Arr.findFirst(read.controls, isProgram),
    Option.filter((program) =>
      pipe(
        Arr.head(read.notes),
        Option.match({ onNone: () => true, onSome: (note) => program.tick <= note.tick }),
      ),
    ),
  );

/**
 * Reads one channel's events into notes and controls, moving its initial program change out of the
 * controls.
 */
export const channelReadOf =
  (end: number): From<readonly [string, readonly PlacedEvent[]], ChannelRead> =>
  ([channel, events]) => {
    const read = {
      channel: Number(channel),
      notes: notesOf(end)(events),
      controls: controlsOf(events),
    };
    const program = initialProgramOf(read);
    return {
      ...read,
      program: pipe(
        program,
        Option.map((control) => control.value),
      ),
      controls: Option.match(program, {
        onNone: () => read.controls,
        onSome: (first) =>
          pipe(
            read.controls,
            Arr.filter((control) => control !== first),
          ),
      }),
    };
  };
