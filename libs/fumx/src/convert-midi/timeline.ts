import { Array as Arr, Match, Option, Order, Record as Rec, pipe } from "effect";
import type { MidiData, MidiEvent } from "midi-file";

import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";
import { NO_MIX, sortedByTick } from "#/timeline/index.ts";
import type { Meter, Part, TempoChange, Text, Timed, Timeline } from "#/timeline/index.ts";

import { channelReadOf } from "./channel.ts";
import type { ChannelRead } from "./channel.ts";
import type { PlacedEvent } from "./placed.ts";

/**
 * Quarter notes in a whole note, used to turn MIDI pulses per quarter into fumx ticks.
 * @hime5 fumx.midi-timeline.quarters-per-whole
 */
const QUARTERS_PER_WHOLE = 4;

/**
 * Starting tick and fallback when a file or track has no events.
 * @hime5 fumx.midi-timeline.none
 */
const NONE = 0;

/**
 * Offset from an event to its running total, since the scan starts with the initial zero.
 * @hime5 fumx.midi-timeline.next
 */
const NEXT = 1;

/** A MIDI event at its fumx tick, marking whether the tick fell exactly on the grid. */
interface Placed {
  readonly tick: number;
  readonly exact: boolean;
  readonly event: MidiEvent;
}

/**
 * Places every event of a track at its absolute fumx tick, given the file's pulses per quarter
 * note.
 */
const placedOf =
  (ppq: number): From<readonly MidiEvent[], readonly Placed[]> =>
  (events) => {
    const raw = Arr.scan(events, NONE, (tick, event) => tick + event.deltaTime);
    return pipe(
      events,
      Arr.map((event, index) => {
        const absolute = Option.getOrElse(Arr.get(raw, index + NEXT), () => NONE);
        const exact = (absolute * TICKS_PER_WHOLE) / (ppq * QUARTERS_PER_WHOLE);
        return { tick: Math.round(exact), exact: Number.isInteger(exact), event };
      }),
    );
  };

/** Keeps an event only when it belongs to a channel, such as notes and controls. */
const channelEventOf: From<Placed, Option.Option<PlacedEvent>> = ({ tick, event }) => {
  if ("channel" in event) {
    return Option.some({ tick, event });
  }
  return Option.none();
};

/** Meta text events the converter keeps: track names, lyrics and markers. */
type TextKind = "name" | "lyric" | "marker";

/** A text event paired with what kind of text it is. */
type KindedText = readonly [TextKind, Text];

/**
 * Everything read from one MIDI track: its name, end, off-grid count, channels, texts, tempos and
 * meters.
 */
interface TrackRead {
  readonly name: Option.Option<string>;
  readonly end: number;
  readonly offGrid: number;
  readonly channels: readonly ChannelRead[];
  readonly texts: Readonly<Record<string, readonly Text[]>>;
  readonly tempos: readonly TempoChange[];
  readonly meters: readonly Meter[];
}

/** Reads a track name, lyric or marker event, ignoring other events. */
const textOf: From<Placed, Option.Option<KindedText>> = ({ tick, event }) =>
  Match.value(event).pipe(
    Match.when({ type: "trackName" }, (text): Option.Option<KindedText> =>
      Option.some(["name", { tick, text: text.text }]),
    ),
    Match.when({ type: "lyrics" }, (text): Option.Option<KindedText> =>
      Option.some(["lyric", { tick, text: text.text }]),
    ),
    Match.when({ type: "marker" }, (text): Option.Option<KindedText> =>
      Option.some(["marker", { tick, text: text.text }]),
    ),
    Match.orElse(() => Option.none<KindedText>()),
  );

/** Reads a tempo change event as a step without a ramp. */
const tempoOf: From<Placed, Option.Option<TempoChange>> = ({ tick, event }) =>
  Match.value(event).pipe(
    Match.when({ type: "setTempo" }, (tempo) =>
      Option.some<TempoChange>({
        tick,
        microseconds: tempo.microsecondsPerBeat,
        target: Option.none(),
      }),
    ),
    Match.orElse(() => Option.none<TempoChange>()),
  );

/** Reads a time signature event. */
const meterOf: From<Placed, Option.Option<Meter>> = ({ tick, event }) =>
  Match.value(event).pipe(
    Match.when({ type: "timeSignature" }, (meter) =>
      Option.some<Meter>({ tick, numerator: meter.numerator, denominator: meter.denominator }),
    ),
    Match.orElse(() => Option.none<Meter>()),
  );

/** Groups the text events of a track by their kind. */
const textsOf: From<readonly Placed[], Readonly<Record<string, readonly Text[]>>> = (placed) =>
  pipe(
    placed,
    Arr.map(textOf),
    Arr.getSomes,
    Arr.groupBy(([kind]): string => kind),
    Rec.map((entries) =>
      pipe(
        entries,
        Arr.map(([, text]) => text),
      ),
    ),
  );

/** Picks the texts of one kind from a track read, empty when it has none. */
const textsIn =
  (kind: TextKind): From<Pick<TrackRead, "texts">, readonly Text[]> =>
  (read) =>
    Option.getOrElse(Rec.get(read.texts, kind), () => []);

/** Orders channel reads by channel number. */
const byChannel = Order.mapInput(Order.Number, (read: ChannelRead) => read.channel);

/** Reads the notes, controls and program of every channel used in a track, ordered by channel. */
const channelsOf =
  (end: number): From<readonly Placed[], readonly ChannelRead[]> =>
  (placed) => {
    const reads = pipe(
      placed,
      Arr.map(channelEventOf),
      Arr.getSomes,
      Arr.groupBy((item) => String(item.event.channel)),
      Rec.toEntries,
      Arr.map(channelReadOf(end)),
    );
    return Arr.sort(reads, byChannel);
  };

/** Reads one MIDI track into its name, end, channels, texts, tempos and meters. */
const readTrack =
  (ppq: number): From<readonly MidiEvent[], TrackRead> =>
  (events) => {
    const placed = placedOf(ppq)(events);
    const end = pipe(
      Arr.last(placed),
      Option.match({ onNone: () => NONE, onSome: (last) => last.tick }),
    );
    const texts = textsOf(placed);
    return {
      name: pipe(
        Arr.head(textsIn("name")({ texts })),
        Option.map((text) => text.text),
      ),
      end,
      offGrid: Arr.countBy(placed, (item) => !item.exact),
      channels: channelsOf(end)(placed),
      texts,
      tempos: pipe(placed, Arr.map(tempoOf), Arr.getSomes),
      meters: pipe(placed, Arr.map(meterOf), Arr.getSomes),
    };
  };

/** Tells whether a channel holds notes, controls or a program change worth turning into a part. */
const isUsed: From<ChannelRead, boolean> = (read) =>
  Arr.isReadonlyArrayNonEmpty(read.notes) ||
  Arr.isReadonlyArrayNonEmpty(read.controls) ||
  Option.isSome(read.program);

/** Turns the used channels of a track into parts, each with the lyrics that fall on its notes. */
const partsOf = (read: TrackRead, track: number): readonly Part[] => {
  const lyrics = textsIn("lyric")(read);
  return pipe(
    read.channels,
    Arr.filter(isUsed),
    Arr.map((channel) => ({
      ...channel,
      track,
      name: read.name,
      lyrics: pipe(
        lyrics,
        Arr.filter((lyric) =>
          pipe(
            channel.notes,
            Arr.some((note) => note.tick === lyric.tick),
          ),
        ),
      ),
    })),
  );
};

/**
 * Takes the song title from the name of a first track that has no channel events, the conductor
 * track.
 */
const titleOf: From<readonly TrackRead[], Option.Option<string>> = (reads) =>
  pipe(
    Arr.head(reads),
    Option.filter((read) => !Arr.isReadonlyArrayNonEmpty(read.channels)),
    Option.flatMap((read) => read.name),
  );

/** Lists the last event tick and every note end of a track, to find where the song ends. */
const endsOf: From<TrackRead, readonly number[]> = (read) => [
  read.end,
  ...pipe(
    read.channels,
    Arr.flatMap((channel) => channel.notes),
    Arr.map((note) => note.end),
  ),
];

/** Gathers timed items of every track into one list ordered by tick. */
const sortedFrom =
  <Item extends Timed>(
    pick: From<TrackRead, readonly Item[]>,
  ): From<readonly TrackRead[], readonly Item[]> =>
  (reads) =>
    sortedByTick(pipe(reads, Arr.flatMap(pick)));

/** Reads a parsed MIDI file into the timeline that the fumx writer lays out. */
export const timelineOf: From<MidiData, Timeline> = (midi) => {
  const reads = pipe(midi.tracks, Arr.map(readTrack(midi.header.ticksPerBeat ?? NONE)));
  return {
    title: titleOf(reads),
    end: Arr.reduce(pipe(reads, Arr.flatMap(endsOf)), NONE, (latest, tick) =>
      Math.max(latest, tick),
    ),
    offGrid: Arr.reduce(reads, NONE, (total, read) => total + read.offGrid),
    tempos: sortedFrom((read) => read.tempos)(reads),
    meters: sortedFrom((read) => read.meters)(reads),
    markers: sortedFrom(textsIn("marker"))(reads),
    parts: pipe(
      reads,
      Arr.flatMap((read, index) => partsOf(read, index)),
    ),
    mix: NO_MIX,
  };
};
