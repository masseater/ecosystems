import { Schema } from "effect";

import { EditSchema, HitSchema, NoteSchema, SliceSchema } from "./events.ts";
import { Name, Share, Ticks, kind } from "./fields.ts";
import { PluginSchema, PluginUseSchema } from "./plugin.ts";
import { EffectSchema, PlayParamSchema, SendSchema } from "./sound.ts";

/**
 * Musical roles a track can be marked with, which analysis uses to judge harmony and voice leading.
 * @hime5 fumx.song.roles
 */
const ROLES = ["melody", "countermelody", "bass", "harmony", "drums", "texture"] as const;

/** Schema that accepts only the musical roles a track can be marked with. */
const RoleSchema = Schema.Literals(ROLES);

/** Musical role of a track in the arrangement, such as melody or bass. */
export type Role = typeof RoleSchema.Type;

/** How a sample is chopped: at detected onsets or into an equal count of pieces. */
const SlicingSchema = Schema.Union([kind("onsets")({}), kind("count")({ count: Schema.Int })]);

/** An audio file declared in a song, optionally chopped into slices. */
const SampleSchema = Schema.Struct({
  name: Name,
  path: Schema.String,
  slices: Schema.OptionFromNullOr(SlicingSchema),
});

/**
 * One sound of a drum kit, from a file and optionally run through a plugin, with default play
 * parameters.
 */
const KitVoiceSchema = Schema.Struct({
  name: Name,
  path: Schema.String,
  plugin: Schema.OptionFromNullOr(PluginUseSchema),
  params: Schema.Array(PlayParamSchema),
});

/** A drum kit made of named voices that hits trigger. */
const KitSchema = Schema.Struct({ name: Name, voices: Schema.Array(KitVoiceSchema) });

/** An audio file mapped to the MIDI key it is recorded at. */
const ZoneSchema = Schema.Struct({ path: Schema.String, root: Schema.Int });

/** Sound source of an instrument made of recorded zones. */
const SamplesSchema = kind("samples")({ zones: Schema.Array(ZoneSchema) });

/** A pitched instrument, playing either recorded zones or a plugin. */
const InstrumentSchema = Schema.Struct({
  name: Name,
  source: Schema.Union([SamplesSchema, PluginUseSchema]),
});

/** What a track plays: a kit, an instrument, or audio. */
const TrackSourceSchema = Schema.Union([
  kind("kit")({ kit: Name }),
  kind("instrument")({ instrument: Name }),
  kind("audio")({}),
]);

/** Level, pan and mute of a track or bus. */
const MixerSchema = Schema.Struct({
  volumeDecibels: Schema.Finite,
  pan: Share,
  muted: Schema.Boolean,
});

/** Level, pan and mute settings of a track or bus. */
export type Mixer = typeof MixerSchema.Type;

/** A track of the song with its sound source, role, routing, mixer, effects and sends. */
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

/** A track of the song: what it plays, how it is routed and mixed. */
export type Track = typeof TrackSchema.Type;

/** A mix bus that tracks send to, with its own mixer, effects and sends. */
const BusSchema = Schema.Struct({
  name: Name,
  mixer: MixerSchema,
  fx: Schema.Array(EffectSchema),
  sends: Schema.Array(SendSchema),
});

/** How deeply one ducked target is lowered. */
const DuckDepthSchema = Schema.Struct({ target: Name, amount: Share });

/**
 * Sidechain ducking that lowers target tracks whenever a source plays, with hold, release and
 * per-target depths.
 */
const DuckSchema = Schema.Struct({
  targets: Schema.Array(Name),
  source: Name,
  holdMilliseconds: Schema.Finite,
  releaseMilliseconds: Schema.Finite,
  depths: Schema.Array(DuckDepthSchema),
});

/** Time signature of a bar with the beat grouping inside it. */
const MeterSchema = Schema.Struct({
  numerator: Schema.Int,
  denominator: Schema.Int,
  groups: Schema.Array(Schema.Int),
});

/** Time signature of a bar, with how its beats are grouped. */
export type Meter = typeof MeterSchema.Type;

/** Gradual tempo change toward a target over a number of bars. */
const RampSchema = Schema.Struct({ bpm: Schema.Finite, bars: Schema.Int });

/** Tempo of a bar with an optional gradual change. */
const TempoSchema = Schema.Struct({
  bpm: Schema.Finite,
  ramp: Schema.OptionFromNullOr(RampSchema),
});

/** Beats per minute of a bar, possibly ramping toward another value. */
export type Tempo = typeof TempoSchema.Type;

/**
 * A stretch of ticks played at one tempo, or ramping toward a target, used to convert ticks into
 * time.
 */
const TempoStepSchema = Schema.Struct({
  offset: Ticks,
  length: Ticks,
  bpm: Schema.Finite,
  target: Schema.OptionFromNullOr(Schema.Finite),
});

/** A stretch of ticks at one tempo, used to turn ticks into seconds. */
export type TempoStep = typeof TempoStepSchema.Type;

/** A bar of the song with its start, length, meter and tempo. */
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

/** A bar of the song with its position, meter and tempo. */
export type Bar = typeof BarSchema.Type;

/** A value with its unit, such as hertz or decibels, used as an automation endpoint. */
const AmountSchema = Schema.Struct({
  unit: Schema.Literals(["hertz", "decibels", "share", "milliseconds", "semitones", "number"]),
  value: Schema.Finite,
});

/** A value with a unit, giving the endpoints of an automation. */
export type Amount = typeof AmountSchema.Type;

/**
 * Mixer settings that automation can target directly instead of an effect parameter.
 * @hime5 fumx.song.mixer-parameters
 */
export const MIXER_PARAMETERS = ["volume", "pan"] as const;

/** A mixer setting that automation can move. */
export type MixerParameter = (typeof MIXER_PARAMETERS)[number];

/**
 * A change of a parameter on a track, bus or effect from one value to another over a time range.
 */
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

/** A gradual change of one parameter over a time range. */
export type Automation = typeof AutomationSchema.Type;

/**
 * MIDI controllers a control event can drive: a CC number, pressure, pitch bend or program change.
 */
const ControllerSchema = Schema.Union([
  kind("cc")({ number: Schema.Int }),
  kind("pressure")({ midi: Schema.OptionFromNullOr(Schema.Int) }),
  kind("bend")({}),
  kind("program")({}),
]);

/** The MIDI controller a control event drives. */
export type Controller = typeof ControllerSchema.Type;

/** A MIDI controller movement on a track over a time range. */
const ControlSchema = Schema.Struct({
  track: Name,
  controller: ControllerSchema,
  bar: Schema.Int,
  start: Ticks,
  length: Ticks,
  value: Schema.Finite,
  target: Schema.OptionFromNullOr(Schema.Finite),
});

/** MIDI controller data sent to a track over a time range. */
export type Control = typeof ControlSchema.Type;

/** Swing applied to a grid of ticks by a given amount. */
const GrooveSchema = Schema.Struct({ grid: Ticks, amount: Share });

/** The whole compiled song: sources, tracks, buses, bars, tempo map and every timed event. */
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

/** A compiled song with everything needed to play, render or analyze it. */
export type Song = typeof SongSchema.Type;
