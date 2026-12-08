import { Array as Arr, Boolean as Bool, Option, pipe } from "effect";

import type { From } from "#/from.ts";
import { microsecondsOf, sortedByTick, sortedNotes } from "#/timeline/index.ts";
import type { Part, TempoChange, Timeline, TimelineNote } from "#/timeline/index.ts";

import { notesOfClip } from "./clips.ts";
import type { PlayedNote } from "./clips.ts";
import type { AlsMidiTrack, LiveSet } from "./live-set.ts";
import { mixOf } from "./mix.ts";
import { locatorsOf, metersOf, tempoPointsOf, tempoSegmentsOf } from "./tempo-map.ts";
import { tickOf } from "./ticks.ts";

/**
 * MIDI channel given to parts played by ordinary instruments.
 * @hime5 fumx.convert-als-timeline.melodic-channel
 */
const MELODIC_CHANNEL = 0;

/**
 * MIDI channel given to parts played by a Drum Rack, the General MIDI percussion channel.
 * @hime5 fumx.convert-als-timeline.drum-channel
 */
const DRUM_CHANNEL = 9;

/**
 * Starting value for the song end and the off-grid count before any note or point is seen.
 * @hime5 fumx.convert-als-timeline.none
 */
const NONE = 0;

/**
 * Tick offset that makes a marker, tempo or meter point end one tick after where it sits.
 * @hime5 fumx.convert-als-timeline.next-tick
 */
const NEXT = 1;

/**
 * Reads a track's visible name from a Live label, preferring the effective name and skipping empty
 * ones.
 */
const nameOf: From<AlsMidiTrack["Name"], Option.Option<string>> = (label) =>
  pipe(
    [label.EffectiveName, label.UserName],
    Arr.map(Option.fromUndefinedOr),
    Arr.getSomes,
    Arr.map((name) => name.Value),
    Arr.findFirst((name) => name !== ""),
  );

/** Tells whether a Live MIDI track holds a Drum Rack, so its part goes on the drum channel. */
const isDrumRack: From<AlsMidiTrack, boolean> = (track) =>
  pipe(
    Option.fromUndefinedOr(track.DeviceChain.DeviceChain),
    Option.flatMap((chain) => Option.fromUndefinedOr(chain.Devices)),
    Option.flatMap((devices) => Option.fromUndefinedOr(devices.DrumGroupDevice)),
    Option.isSome,
  );

/**
 * Notes read from a Live track's arrangement clips with the count of notes that fell off the tick
 * grid.
 */
interface TrackNotes {
  readonly notes: readonly TimelineNote[];
  readonly offGrid: number;
}

/**
 * Places every note of a track's arrangement clips on the tick grid and counts those that did not
 * land exactly.
 */
const trackNotesOf: From<AlsMidiTrack, TrackNotes> = (track) => {
  const played: readonly PlayedNote[] = pipe(
    track.DeviceChain.MainSequencer.ClipTimeable.ArrangerAutomation.Events.MidiClip ?? [],
    Arr.flatMap(notesOfClip),
  );
  const placed = pipe(
    played,
    Arr.map((note) => ({
      note,
      start: tickOf(note.beat),
      end: tickOf(note.beat + note.length),
    })),
  );
  return {
    notes: sortedNotes(
      pipe(
        placed,
        Arr.map(({ note, start, end }): TimelineNote => ({
          tick: start.tick,
          end: end.tick,
          midi: note.midi,
          velocity: note.velocity,
          release: note.release,
        })),
      ),
    ),
    offGrid: Arr.countBy(placed, ({ start, end }) => !start.exact || !end.exact),
  };
};

/** Part made from one Live track together with how many of its notes fell off the grid. */
interface PartRead {
  readonly part: Part;
  readonly offGrid: number;
}

/** Turns one Live MIDI track into a timeline part on the melodic or drum channel. */
const partOf = (track: AlsMidiTrack, index: number): PartRead => {
  const read = trackNotesOf(track);
  return {
    part: {
      track: index,
      channel: Bool.match(isDrumRack(track), {
        onFalse: () => MELODIC_CHANNEL,
        onTrue: () => DRUM_CHANNEL,
      }),
      name: nameOf(track.Name),
      program: Option.none(),
      notes: read.notes,
      controls: [],
      lyrics: [],
    },
    offGrid: read.offGrid,
  };
};

/** Converts the tempo automation of a Live Set into tempo changes on the tick grid. */
const temposOf: From<LiveSet, readonly TempoChange[]> = (liveSet) =>
  pipe(
    tempoSegmentsOf(tempoPointsOf(liveSet)),
    Arr.map((segment): TempoChange => ({
      tick: tickOf(segment.beat).tick,
      microseconds: microsecondsOf(segment.bpm),
      target: pipe(segment.target, Option.map(microsecondsOf)),
    })),
  );

/** Picks the latest tick among the given ones, or zero for none. */
const lastOf: From<readonly number[], number> = (ticks) =>
  Arr.reduce(ticks, NONE, (latest, tick) => Math.max(latest, tick));

/**
 * Builds the timeline of a Live Set from its non-empty MIDI tracks, locators, tempos, meters and
 * mix, so it can be written as fumx.
 */
export const timelineOf: From<LiveSet, Timeline> = (liveSet) => {
  const reads = pipe(
    liveSet.Tracks.MidiTrack ?? [],
    Arr.map(partOf),
    Arr.filter((read) => Arr.isReadonlyArrayNonEmpty(read.part.notes)),
  );
  const parts = pipe(
    reads,
    Arr.map((read) => read.part),
  );
  const markers = sortedByTick(
    pipe(
      locatorsOf(liveSet),
      Arr.map((locator) => ({ tick: tickOf(locator.beat).tick, text: locator.name })),
    ),
  );
  const tempos = temposOf(liveSet);
  const meters = pipe(
    metersOf(liveSet),
    Arr.map((meter) => ({
      tick: tickOf(meter.beat).tick,
      numerator: meter.numerator,
      denominator: meter.denominator,
    })),
  );
  const noteEnds = pipe(
    parts,
    Arr.flatMap((part) => part.notes),
    Arr.map((note) => note.end),
  );
  const pointEnds = pipe(
    [...markers, ...tempos, ...meters],
    Arr.map((point) => point.tick + NEXT),
  );
  return {
    title: Option.none(),
    end: lastOf([...noteEnds, ...pointEnds]),
    offGrid: Arr.reduce(reads, NONE, (sum, read) => sum + read.offGrid),
    tempos,
    meters,
    markers,
    parts,
    mix: mixOf(nameOf)(liveSet),
  };
};
