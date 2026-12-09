import { Schema } from "effect";

import { Name, OptionalNumber, Share, Ticks, kind } from "./fields.ts";
import { PluginArgumentSchema } from "./plugin.ts";
import { PlayParamSchema } from "./sound.ts";

/** @hime5 fumx.events.timed-fields */
const timedFields = {
  track: Name,
  line: Schema.Int,
  sourceLine: Schema.Int,
  sourceColumn: Schema.Int,
  bar: Schema.Int,
  offset: Ticks,
  start: Ticks,
  length: Ticks,
  nudgeMilliseconds: Schema.Finite,
  nudgeSeconds: Schema.Finite,
};

/** @hime5 fumx.events.lyric-schema */
const LyricSchema = Schema.Union([kind("syllable")({ text: Schema.String }), kind("melisma")({})]);

export type Lyric = typeof LyricSchema.Type;

/** @hime5 fumx.events.articulation-schema */
const ArticulationSchema = Schema.Literals(["staccato", "legato", "accent"]);

/** @hime5 fumx.events.bend-point-schema */
const BendPointSchema = Schema.Struct({
  milliseconds: Schema.Finite,
  seconds: Schema.Finite,
  semitones: Schema.Finite,
});

/** @hime5 fumx.events.note-schema */
export const NoteSchema = Schema.Struct({
  ...timedFields,
  midi: Schema.Int,
  cents: Schema.Finite,
  spelling: Schema.String,
  velocity: Share,
  releaseVelocity: Schema.OptionFromNullOr(Share),
  gate: Share,
  articulation: Schema.OptionFromNullOr(ArticulationSchema),
  lyric: Schema.OptionFromNullOr(LyricSchema),
  bend: Schema.Array(BendPointSchema),
  params: Schema.Array(PlayParamSchema),
  args: Schema.Array(PluginArgumentSchema),
});

export type Note = typeof NoteSchema.Type;

/** @hime5 fumx.events.hit-schema */
export const HitSchema = Schema.Struct({
  ...timedFields,
  voice: Name,
  velocity: Share,
  releaseVelocity: Schema.OptionFromNullOr(Share),
  bend: Schema.Array(BendPointSchema),
  params: Schema.Array(PlayParamSchema),
  args: Schema.Array(PluginArgumentSchema),
});

export type Hit = typeof HitSchema.Type;

/** @hime5 fumx.events.slice-schema */
export const SliceSchema = Schema.Struct({
  ...timedFields,
  sample: Name,
  index: Schema.Int,
  velocity: Share,
  params: Schema.Array(PlayParamSchema),
});

export type Slice = typeof SliceSchema.Type;

/** @hime5 fumx.events.edit-kind-schema */
const EditKindSchema = Schema.Literals(["mute", "stutter", "tapestop", "reverse-slice"]);

/** @hime5 fumx.events.repeat-schema */
const RepeatSchema = Schema.Struct({ ticks: Ticks, count: Schema.OptionFromNullOr(Schema.Int) });

/** @hime5 fumx.events.edit-schema */
export const EditSchema = Schema.Struct({
  ...timedFields,
  edit: EditKindSchema,
  every: Schema.OptionFromNullOr(RepeatSchema),
  fadeMilliseconds: OptionalNumber,
});

export type Edit = typeof EditSchema.Type;
