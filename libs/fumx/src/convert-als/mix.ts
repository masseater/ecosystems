import { Array as Arr, Option, pipe } from "effect";

import type { From } from "#/from.ts";
import { MIXER_PARAMETERS } from "#/song/index.ts";
import type {
  BusMix,
  Envelope,
  Level,
  Mix,
  MixParameter,
  MixPoint,
  TrackMix,
  TrackSend,
} from "#/timeline/index.ts";

import type { AlsMidiTrack, AlsMixer, AlsReturnTrack, LiveSet, Parameter } from "./live-set.ts";
import { SONG_START, envelopeOf } from "./tempo-map.ts";
import type { Automated } from "./tempo-map.ts";
import { tickOf } from "./ticks.ts";

/**
 * Factor between a tenfold change of linear gain and its change in decibels.
 * @hime5 fumx.mix.decibels-per-decade
 */
const DECIBELS_PER_DECADE = 20;

/**
 * Floor in decibels that Live treats as silence, so zero gain does not become negative infinity.
 * @hime5 fumx.mix.silent-decibels
 */
const SILENT_DECIBELS = -70;

/**
 * Send amount at or below which a return send is considered inaudible and dropped.
 * @hime5 fumx.mix.audible-send
 */
const AUDIBLE_SEND = 0.001;

/**
 * Neutral value for volume, pan and send amount when Live stores nothing.
 * @hime5 fumx.mix.none
 */
const NONE = 0;

/**
 * Number of points an envelope must exceed to count as automation rather than a single fixed value.
 * @hime5 fumx.mix.next
 */
const NEXT = 1;

/**
 * Base of the logarithm that relates gain to decibels.
 * @hime5 fumx.mix.decimal-base
 */
const DECIMAL_BASE = 10;

/**
 * Linear gain at the silence floor, the smallest gain converted to decibels.
 * @hime5 fumx.mix.silent-gain
 */
const SILENT = DECIMAL_BASE ** (SILENT_DECIBELS / DECIBELS_PER_DECADE);

/** Converts a linear Live gain to decibels, clamping at the silence floor. */
const decibelsOf: From<number, number> = (gain) =>
  DECIBELS_PER_DECADE * Math.log10(Math.max(gain, SILENT));

/**
 * Volume and pan mixer parameter names, taken from the shared list so they match the song model.
 */
const [VOLUME, PAN] = MIXER_PARAMETERS;

/**
 * Converters from Live's stored value of each mixer parameter to the value fumx writes.
 * @hime5 fumx.mix.values
 */
const VALUES: Readonly<Record<MixParameter, From<number, number>>> = {
  volume: decibelsOf,
  pan: (pan) => pan,
};

/**
 * Value each mixer parameter takes when Live stores neither automation nor a manual setting.
 * @hime5 fumx.mix.resting
 */
const RESTING: Readonly<Record<MixParameter, number>> = { volume: NONE, pan: NONE };

/** Track whose automation envelopes are searched, paired with the mixer parameter being read. */
type Owned = Readonly<{ owner: Automated; parameter: MixParameter }>;

/**
 * Reads the automation points of a mixer control as fumx ticks and values, dropping non-finite
 * values.
 */
const pointsOf =
  ({ owner, parameter }: Owned): From<Parameter, readonly MixPoint[]> =>
  (control) =>
    pipe(
      envelopeOf(owner)(control),
      Arr.map((event) => ({
        tick: tickOf(Math.max(event.Time, SONG_START)).tick,
        value: VALUES[parameter](Number(event.Value)),
      })),
      Arr.filter((point) => Number.isFinite(point.value)),
    );

/**
 * Gives the value a mixer control starts at: the first automation point, else the manual setting,
 * else the resting value.
 */
const startOf =
  (owned: Owned): From<Parameter, number> =>
  (control) =>
    pipe(
      pointsOf(owned)(control),
      Arr.head,
      Option.map((point) => point.value),
      Option.orElse(() =>
        pipe(
          Option.fromUndefinedOr(control.Manual),
          Option.map((manual) => VALUES[owned.parameter](manual.Value)),
        ),
      ),
      Option.getOrElse(() => RESTING[owned.parameter]),
    );

/** Reads the starting volume, pan and mute state of a mixer. */
const levelOf =
  (owner: Automated): From<AlsMixer, Level> =>
  (mixer) => ({
    decibels: startOf({ owner, parameter: VOLUME })(mixer.Volume),
    pan: startOf({ owner, parameter: PAN })(mixer.Pan),
    muted: pipe(
      Option.fromUndefinedOr(mixer.Speaker),
      Option.flatMap((speaker) => Option.fromUndefinedOr(speaker.Manual)),
      Option.exists((manual) => manual.Value === "false"),
    ),
  });

/** Lists the audible sends of a mixer to each return bus. */
const sendsOf: From<AlsMixer, readonly TrackSend[]> = (mixer) =>
  pipe(
    Option.fromUndefinedOr(mixer.Sends),
    Option.flatMap((sends) => Option.fromUndefinedOr(sends.TrackSendHolder)),
    Option.getOrElse(() => []),
    Arr.map((holder, bus) => ({
      bus,
      amount: pipe(
        Option.fromUndefinedOr(holder.Send.Manual),
        Option.match({ onNone: () => NONE, onSome: (manual) => manual.Value }),
      ),
    })),
    Arr.filter((send) => send.amount > AUDIBLE_SEND),
  );

/** Collects the volume and pan automation of a mixer that actually changes over time. */
const envelopesOf =
  (owner: Automated): From<AlsMixer, readonly Envelope[]> =>
  (mixer) =>
    pipe(
      [
        { parameter: "volume" as const, control: mixer.Volume },
        { parameter: "pan" as const, control: mixer.Pan },
      ],
      Arr.map(({ parameter, control }) => ({
        parameter,
        points: pointsOf({ owner, parameter })(control),
      })),
      Arr.filter((envelope) => envelope.points.length > NEXT),
    );

/** Reads the level, sends and automation of a MIDI track's mixer, if the track has one. */
const trackMixOf: From<AlsMidiTrack, Option.Option<TrackMix>> = (track) =>
  pipe(
    Option.fromUndefinedOr(track.DeviceChain.Mixer),
    Option.map((mixer) => ({
      level: levelOf(track)(mixer),
      sends: sendsOf(mixer),
      envelopes: envelopesOf(track)(mixer),
    })),
  );

/**
 * Automation owner without envelopes, used for return tracks whose automation is not read.
 * @hime5 fumx.mix.no-envelopes
 */
const NO_ENVELOPES: Automated = {};

/** Reads a return track's name and level as a mix bus. */
const busOf =
  (nameOf: From<AlsReturnTrack["Name"], Option.Option<string>>): From<AlsReturnTrack, BusMix> =>
  (track) => ({
    name: nameOf(track.Name),
    level: pipe(
      Option.fromUndefinedOr(track.DeviceChain.Mixer),
      Option.match({
        onNone: () => ({ decibels: NONE, pan: NONE, muted: false }),
        onSome: levelOf(NO_ENVELOPES),
      }),
    ),
  });

/** Reads the mix of a Live set: per-track levels, sends and automation, and the return buses. */
export const mixOf =
  (nameOf: From<AlsReturnTrack["Name"], Option.Option<string>>): From<LiveSet, Mix> =>
  (liveSet) => ({
    tracks: new Map(
      pipe(
        liveSet.Tracks.MidiTrack ?? [],
        Arr.flatMap((track, index) =>
          pipe(
            trackMixOf(track),
            Option.map((mix) => [index, mix] as const),
            Option.toArray,
          ),
        ),
      ),
    ),
    buses: pipe(liveSet.Tracks.ReturnTrack ?? [], Arr.map(busOf(nameOf))),
  });
