import { Schema } from "effect";

import { EditSchema, HitSchema, NoteSchema, SliceSchema } from "./events.ts";
import { Name, Share, Ticks, kind } from "./fields.ts";
import { PluginSchema, PluginUseSchema } from "./plugin.ts";
import { EffectSchema, PlayParamSchema, SendSchema } from "./sound.ts";

/** @hime5 fumx.song.roles */
const ROLES = ["melody", "countermelody", "bass", "harmony", "drums", "texture"] as const;

/** @hime5 fumx.song.role-schema */
const RoleSchema = Schema.Literals(ROLES);

export type Role = typeof RoleSchema.Type;

/** @hime5 fumx.song.slicing-schema */
const SlicingSchema = Schema.Union([kind("onsets")({}), kind("count")({ count: Schema.Int })]);

/** @hime5 fumx.song.sample-schema */
const SampleSchema = Schema.Struct({
  name: Name,
  path: Schema.String,
  slices: Schema.OptionFromNullOr(SlicingSchema),
});

/** @hime5 fumx.song.kit-voice-schema */
const KitVoiceSchema = Schema.Struct({
  name: Name,
  path: Schema.String,
  plugin: Schema.OptionFromNullOr(PluginUseSchema),
  params: Schema.Array(PlayParamSchema),
});

/** @hime5 fumx.song.kit-schema */
const KitSchema = Schema.Struct({ name: Name, voices: Schema.Array(KitVoiceSchema) });

/** @hime5 fumx.song.zone-schema */
const ZoneSchema = Schema.Struct({ path: Schema.String, root: Schema.Int });

/** @hime5 fumx.song.samples-schema */
const SamplesSchema = kind("samples")({ zones: Schema.Array(ZoneSchema) });

/** @hime5 fumx.song.instrument-schema */
const InstrumentSchema = Schema.Struct({
  name: Name,
  source: Schema.Union([SamplesSchema, PluginUseSchema]),
});

/** @hime5 fumx.song.track-source-schema */
const TrackSourceSchema = Schema.Union([
  kind("kit")({ kit: Name }),
  kind("instrument")({ instrument: Name }),
  kind("audio")({}),
]);

/** @hime5 fumx.song.mixer-schema */
const MixerSchema = Schema.Struct({
  volumeDecibels: Schema.Finite,
  pan: Share,
  muted: Schema.Boolean,
});

export type Mixer = typeof MixerSchema.Type;

/** @hime5 fumx.song.track-schema */
const TrackSchema = Schema.Struct({
  name: Name,
  source: TrackSourceSchema,
  role: Schema.OptionFromNullOr(RoleSchema),
  into: Schema.OptionFromNullOr(Name),
  mono: Schema.Boolean,
  mixer: MixerSchema,
  fx: Schema.Array(EffectSchema),
  sends: Schema.Array(SendSchema),
});

export type Track = typeof TrackSchema.Type;

/** @hime5 fumx.song.bus-schema */
const BusSchema = Schema.Struct({
  name: Name,
  mixer: MixerSchema,
  fx: Schema.Array(EffectSchema),
  sends: Schema.Array(SendSchema),
});

/** @hime5 fumx.song.duck-depth-schema */
const DuckDepthSchema = Schema.Struct({ target: Name, amount: Share });

/** @hime5 fumx.song.duck-schema */
const DuckSchema = Schema.Struct({
  targets: Schema.Array(Name),
  source: Name,
  holdMilliseconds: Schema.Finite,
  releaseMilliseconds: Schema.Finite,
  depths: Schema.Array(DuckDepthSchema),
});

/** @hime5 fumx.song.meter-schema */
const MeterSchema = Schema.Struct({
  numerator: Schema.Int,
  denominator: Schema.Int,
  groups: Schema.Array(Schema.Int),
});

export type Meter = typeof MeterSchema.Type;

/** @hime5 fumx.song.ramp-schema */
const RampSchema = Schema.Struct({ bpm: Schema.Finite, bars: Schema.Int });

/** @hime5 fumx.song.tempo-schema */
const TempoSchema = Schema.Struct({
  bpm: Schema.Finite,
  ramp: Schema.OptionFromNullOr(RampSchema),
});

export type Tempo = typeof TempoSchema.Type;

/** @hime5 fumx.song.tempo-step-schema */
const TempoStepSchema = Schema.Struct({
  offset: Ticks,
  length: Ticks,
  bpm: Schema.Finite,
  target: Schema.OptionFromNullOr(Schema.Finite),
});

export type TempoStep = typeof TempoStepSchema.Type;

/** @hime5 fumx.song.bar-schema */
const BarSchema = Schema.Struct({
  index: Schema.Int,
  start: Ticks,
  length: Ticks,
  meter: MeterSchema,
  tempo: TempoSchema,
  tempoSteps: Schema.Array(TempoStepSchema),
  section: Schema.OptionFromNullOr(Schema.String),
  mark: Schema.OptionFromNullOr(Schema.String),
});

export type Bar = typeof BarSchema.Type;

/** @hime5 fumx.song.amount-schema */
const AmountSchema = Schema.Struct({
  unit: Schema.Literals(["hertz", "decibels", "share", "milliseconds", "semitones", "number"]),
  value: Schema.Finite,
});

export type Amount = typeof AmountSchema.Type;

/** @hime5 fumx.song.mixer-parameters */
export const MIXER_PARAMETERS = ["volume", "pan"] as const;

export type MixerParameter = (typeof MIXER_PARAMETERS)[number];

/** @hime5 fumx.song.automation-schema */
const AutomationSchema = Schema.Struct({
  target: Name,
  parameter: Name,
  from: AmountSchema,
  to: AmountSchema,
  bar: Schema.Int,
  start: Ticks,
  bars: Schema.Int,
  curve: Schema.Literals(["linear", "exp"]),
});

export type Automation = typeof AutomationSchema.Type;

/** @hime5 fumx.song.controller-schema */
const ControllerSchema = Schema.Union([
  kind("cc")({ number: Schema.Int }),
  kind("pressure")({ midi: Schema.OptionFromNullOr(Schema.Int) }),
  kind("bend")({}),
  kind("program")({}),
]);

export type Controller = typeof ControllerSchema.Type;

/** @hime5 fumx.song.control-schema */
const ControlSchema = Schema.Struct({
  track: Name,
  controller: ControllerSchema,
  bar: Schema.Int,
  start: Ticks,
  length: Ticks,
  value: Schema.Finite,
  target: Schema.OptionFromNullOr(Schema.Finite),
});

export type Control = typeof ControlSchema.Type;

/** @hime5 fumx.song.groove-schema */
const GrooveSchema = Schema.Struct({ grid: Ticks, amount: Share });

/** @hime5 fumx.song.song-schema */
export const SongSchema = Schema.Struct({
  title: Schema.String,
  groove: Schema.OptionFromNullOr(GrooveSchema),
  samples: Schema.Array(SampleSchema),
  kits: Schema.Array(KitSchema),
  instruments: Schema.Array(InstrumentSchema),
  buses: Schema.Array(BusSchema),
  tracks: Schema.Array(TrackSchema),
  plugins: Schema.Array(PluginSchema),
  ducks: Schema.Array(DuckSchema),
  master: Schema.Array(EffectSchema),
  mix: Schema.OptionFromNullOr(PluginUseSchema),
  tailSeconds: Schema.OptionFromNullOr(Schema.Finite),
  bars: Schema.Array(BarSchema),
  notes: Schema.Array(NoteSchema),
  hits: Schema.Array(HitSchema),
  slices: Schema.Array(SliceSchema),
  edits: Schema.Array(EditSchema),
  automations: Schema.Array(AutomationSchema),
  controls: Schema.Array(ControlSchema),
});

export type Song = typeof SongSchema.Type;
