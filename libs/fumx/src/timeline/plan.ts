import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

import type { From } from "#/from.ts";

import type { Level, Part, Timeline, TimelineControl, TrackMix } from "./events.ts";
import { DRUMS, FIRST_DRUM, PROGRAMS } from "./general-midi.ts";
import { groupsOf, isDrumPart, linesOf } from "./groups.ts";
import type { Line } from "./groups.ts";
import { nameFrom, uniqueAmong } from "./names.ts";

/**
 * Zero, used as the tick of a drum part's program and the neutral level and pan.
 * @hime5 fumx.plan.none
 */
const NONE = 0;

/**
 * Offset from a zero-based index to the next item or to a one-based number shown to people.
 * @hime5 fumx.plan.next
 */
const NEXT = 1;

/**
 * Most parts that may carry the same name before their names get a channel number added.
 * @hime5 fumx.plan.shared
 */
const SHARED = 1;

/**
 * General MIDI program a part without a program change plays, the acoustic grand piano.
 * @hime5 fumx.plan.default-program
 */
const DEFAULT_PROGRAM = 0;

/** What a track plays: a General MIDI instrument by program, or the drum kit. */
export type Source =
  | { readonly kind: "instrument"; readonly instrument: string; readonly program: number }
  | { readonly kind: "kit" };

/**
 * A part with its unique track name, sound source, voice lines, controls and mixer settings
 * decided.
 */
export interface PlannedPart {
  readonly part: Part;
  readonly name: string;
  readonly source: Source;
  readonly lines: readonly Line[];
  readonly controls: readonly TimelineControl[];
  readonly mix: TrackMix;
}

/** An effect bus with its unique name and level. */
export interface PlannedBus {
  readonly name: string;
  readonly level: Level;
}

/** Decisions made before writing a song: its tracks, buses, instruments and drum voices. */
export interface Plan {
  readonly parts: readonly PlannedPart[];
  readonly buses: readonly PlannedBus[];
  readonly instruments: ReadonlyMap<number, string>;
  readonly drumVoices: ReadonlyMap<number, string>;
}

/** Name of a General MIDI drum voice by key, or a generic name for keys outside the kit. */
const drumNameOf: From<number, string> = (midi) =>
  Option.getOrElse(Arr.get(DRUMS, midi - FIRST_DRUM), () => `note-${String(midi)}`);

/** Name of a General MIDI program, or a generic name for numbers outside the table. */
const programNameOf: From<number, string> = (program) =>
  Option.getOrElse(Arr.get(PROGRAMS, program), () => `program-${String(program)}`);

/**
 * Text identifying which controller a change targets, so changes to the same controller can be
 * grouped.
 */
export const controllerKeyOf: From<Pick<TimelineControl, "controller">, string> = ({
  controller,
}) => {
  if (controller.kind === "cc") {
    return `cc ${String(controller.number)}`;
  }
  if (controller.kind === "pressure") {
    return Option.match(controller.midi, {
      onNone: () => "pressure",
      onSome: (midi) => `pressure ${String(midi)}`,
    });
  }
  return controller.kind;
};

/**
 * Tells whether a control change is the last one to its controller at its tick, the one that takes
 * effect.
 */
const isLastAtTick: From<readonly TimelineControl[], From<number, boolean>> =
  (controls) => (index) =>
    pipe(
      Option.all([Arr.get(controls, index), Arr.get(controls, index + NEXT)]),
      Option.match({
        onNone: () => true,
        onSome: ([control, next]) =>
          next.tick !== control.tick || controllerKeyOf(next) !== controllerKeyOf(control),
      }),
    );

/** Ordering of control changes by controller, then by position in the song. */
const byControllerThenTick = Order.combine(
  Order.mapInput(Order.String, controllerKeyOf),
  Order.mapInput(Order.Number, (control: TimelineControl) => control.tick),
);

/**
 * Control changes of a part to write, keeping only the final one per controller and tick and adding
 * a drum part's program.
 */
const controlsOf: From<Part, readonly TimelineControl[]> = (part) => {
  const drumProgram = pipe(
    part.program,
    Option.filter(() => isDrumPart(part)),
    Option.map((value): TimelineControl => ({
      tick: NONE,
      controller: { kind: "program" },
      value,
    })),
    Option.toArray,
  );
  const sorted = Arr.sort([...drumProgram, ...part.controls], byControllerThenTick);
  return pipe(
    sorted,
    Arr.filter((_control, index) => isLastAtTick(sorted)(index)),
  );
};

/** Program a part plays, defaulting to the first General MIDI program. */
const programOf: From<Part, number> = (part) =>
  Option.getOrElse(part.program, () => DEFAULT_PROGRAM);

/** Name a part carries in the MIDI file, or empty when it has none. */
const labelOf: From<Part, string> = (part) => Option.getOrElse(part.name, () => "");

/** Names each distinct program that melodic parts play, for the instrument declarations. */
const instrumentsOf: From<readonly Part[], ReadonlyMap<number, string>> = (parts) =>
  new Map(
    pipe(
      parts,
      Arr.filter((part) => !isDrumPart(part)),
      Arr.map(programOf),
      Arr.dedupe,
      Arr.map((program) => [program, nameFrom([programNameOf(program)])] as const),
    ),
  );

/** Names each drum key that drum parts play, in key order, for the kit declaration. */
const drumVoicesOf: From<readonly Part[], ReadonlyMap<number, string>> = (parts) => {
  const midis = pipe(
    parts,
    Arr.filter(isDrumPart),
    Arr.flatMap((part) => part.notes),
    Arr.map((note) => note.midi),
    Arr.dedupe,
  );
  return new Map(
    pipe(
      Arr.sort(midis, Order.Number),
      Arr.map((midi) => [midi, drumNameOf(midi)] as const),
    ),
  );
};

/** Name of a part, with its channel added when other parts carry the same name. */
const channelledOf: From<ReadonlySet<string>, From<Part, string>> = (shared) => (part) => {
  const label = labelOf(part);
  if (shared.has(label)) {
    return `${label} ch${String(part.channel + NEXT)}`;
  }
  return label;
};

/** Name to give a part without its own: drums, or its instrument's name. */
const fallbackOf: From<Part, string> = (part) => {
  if (isDrumPart(part)) {
    return "drums";
  }
  return programNameOf(programOf(part));
};

/** Names to try for a part in order of preference, ending with its track number. */
const candidatesOf: From<ReadonlySet<string>, From<Part, readonly string[]>> =
  (shared) => (part) => [
    channelledOf(shared)(part),
    fallbackOf(part),
    `track ${String(part.track)}`,
  ];

/** Part names that more than one part carries. */
const sharedLabelsOf: From<readonly Part[], ReadonlySet<string>> = (parts) =>
  new Set(
    pipe(
      parts,
      Arr.groupBy(labelOf),
      Rec.filter((same) => same.length > SHARED),
      Rec.keys,
    ),
  );

/** Decides whether a part plays the drum kit or which declared instrument it uses. */
const sourceOf: From<ReadonlyMap<number, string>, From<Part, Source>> = (instruments) => (part) => {
  if (isDrumPart(part)) {
    return { kind: "kit" };
  }
  const program = programOf(part);
  return { kind: "instrument", instrument: instruments.get(program) ?? "", program };
};

/** Track names already given, so the next name avoids them. */
const namesOf: From<readonly PlannedPart[], ReadonlySet<string>> = (planned) =>
  new Set(
    pipe(
      planned,
      Arr.map((done) => done.name),
    ),
  );

/**
 * What naming and planning each part needs: declared instruments, name candidates and track mixer
 * settings.
 */
interface Naming {
  readonly instruments: Plan["instruments"];
  readonly candidates: From<Part, readonly string[]>;
  readonly mixes: Timeline["mix"]["tracks"];
}

/**
 * Mixer settings for a track that has none in the source: unity level, centered, unmuted, no sends
 * or automation.
 * @hime5 fumx.plan.unmixed
 */
const UNMIXED: TrackMix = {
  level: { decibels: NONE, pan: NONE, muted: false },
  sends: [],
  envelopes: [],
};

/** A step that folds one item into an accumulated state. */
type Reducer<State, Item> = (state: State, item: Item) => State;

/**
 * Planned parts before the first part is planned.
 * @hime5 fumx.plan.no-parts
 */
const NO_PARTS: readonly PlannedPart[] = [];

/** Plans one more part, giving it a name not taken by earlier parts. */
const nextPart: From<Naming, Reducer<readonly PlannedPart[], Part>> =
  (naming) => (planned, part) => {
    const name = uniqueAmong(namesOf(planned))(nameFrom(naming.candidates(part)));
    return Arr.append(planned, {
      part,
      name,
      source: sourceOf(naming.instruments)(part),
      lines: linesOf(groupsOf(part)),
      controls: controlsOf(part),
      mix: naming.mixes.get(part.track) ?? UNMIXED,
    });
  };

/** Track names already taken and the buses to name. */
type BusNaming = Readonly<{ taken: ReadonlySet<string>; buses: Timeline["mix"]["buses"] }>;

/** Gives each effect bus a unique name, from its own name or its number. */
const busesOf: From<BusNaming, readonly PlannedBus[]> = ({ taken, buses }) => {
  const used = new Set(taken);
  const named: PlannedBus[] = [];
  for (const [index, bus] of buses.entries()) {
    const name = uniqueAmong(used)(
      nameFrom([...Option.toArray(bus.name), `bus ${String(index + NEXT)}`]),
    );
    used.add(name);
    named.push({ name, level: bus.level });
  }
  return named;
};

/**
 * Decides track names, instruments, drum voices and buses of a timeline before it is written as
 * fumx.
 */
export const planOf: From<Timeline, Plan> = (timeline) => {
  const instruments = instrumentsOf(timeline.parts);
  const candidates = candidatesOf(sharedLabelsOf(timeline.parts));
  const parts = Arr.reduce(
    timeline.parts,
    NO_PARTS,
    nextPart({ instruments, candidates, mixes: timeline.mix.tracks }),
  );
  return {
    parts,
    buses: busesOf({ taken: namesOf(parts), buses: timeline.mix.buses }),
    instruments,
    drumVoices: drumVoicesOf(timeline.parts),
  };
};
