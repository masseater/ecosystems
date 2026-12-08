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

/** @hime5 fumx.mix.decibels-per-decade Factor between a tenfold change of linear gain and its change in decibels. */
const DECIBELS_PER_DECADE = 20;

/** @hime5 fumx.mix.silent-decibels Floor in decibels that Live treats as silence, so zero gain does not become negative infinity. */
const SILENT_DECIBELS = -70;

/** @hime5 fumx.mix.audible-send Send amount at or below which a return send is considered inaudible and dropped. */
const AUDIBLE_SEND = 0.001;

/** @hime5 fumx.mix.none Neutral value for volume, pan and send amount when Live stores nothing. */
const NONE = 0;

/** @hime5 fumx.mix.next Number of points an envelope must exceed to count as automation rather than a single fixed value. */
const NEXT = 1;

/** @hime5 fumx.mix.decimal-base Base of the logarithm that relates gain to decibels. */
const DECIMAL_BASE = 10;

/** @hime5 fumx.mix.silent-gain Linear gain at the silence floor, the smallest gain converted to decibels. */
const SILENT = DECIMAL_BASE ** (SILENT_DECIBELS / DECIBELS_PER_DECADE);

const decibelsOf: From<number, number> = (gain) =>
  DECIBELS_PER_DECADE * Math.log10(Math.max(gain, SILENT));

const [VOLUME, PAN] = MIXER_PARAMETERS;

/** @hime5 fumx.mix.values Converters from Live's stored value of each mixer parameter to the value fumx writes. */
const VALUES: Readonly<Record<MixParameter, From<number, number>>> = {
  volume: decibelsOf,
  pan: (pan) => pan,
};

/** @hime5 fumx.mix.resting Value each mixer parameter takes when Live stores neither automation nor a manual setting. */
const RESTING: Readonly<Record<MixParameter, number>> = { volume: NONE, pan: NONE };

type Owned = Readonly<{ owner: Automated; parameter: MixParameter }>;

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

const trackMixOf: From<AlsMidiTrack, Option.Option<TrackMix>> = (track) =>
  pipe(
    Option.fromUndefinedOr(track.DeviceChain.Mixer),
    Option.map((mixer) => ({
      level: levelOf(track)(mixer),
      sends: sendsOf(mixer),
      envelopes: envelopesOf(track)(mixer),
    })),
  );

/** @hime5 fumx.mix.no-envelopes Automation owner without envelopes, used for return tracks whose automation is not read. */
const NO_ENVELOPES: Automated = {};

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
