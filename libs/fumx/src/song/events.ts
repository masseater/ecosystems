import { Schema } from "effect";

import { Name, OptionalNumber, Share, Ticks, kind } from "./fields.ts";
import { PluginArgumentSchema } from "./plugin.ts";
import { PlayParamSchema } from "./sound.ts";

/**
 * Fields every timed event shares: its track, where it is written, its bar and tick position, its
 * length and its timing nudge.
 * @hime5 fumx.events.timed-fields
 */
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

/** Lyric sung on a note, either a syllable or a melisma that holds the previous syllable. */
const LyricSchema = Schema.Union([kind("syllable")({ text: Schema.String }), kind("melisma")({})]);

/** Lyric sung on a note, either a syllable or a melisma held over from the previous syllable. */
export type Lyric = typeof LyricSchema.Type;

/** Playing styles a note can be marked with. */
const ArticulationSchema = Schema.Literals(["staccato", "legato", "accent"]);

/** A pitch bend point, giving the offset in time and the bend in semitones. */
const BendPointSchema = Schema.Struct({
  milliseconds: Schema.Finite,
  seconds: Schema.Finite,
  semitones: Schema.Finite,
});

/**
 * A pitched note on an instrument track with velocity, gate, articulation, lyric, bend and per-note
 * parameters.
 */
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

/** A pitched note played on an instrument track, with its timing and expression. */
export type Note = typeof NoteSchema.Type;

/** A strike of a drum kit voice with its velocity, bend and parameters. */
export const HitSchema = Schema.Struct({
  ...timedFields,
  voice: Name,
  velocity: Share,
  releaseVelocity: Schema.OptionFromNullOr(Share),
  bend: Schema.Array(BendPointSchema),
  params: Schema.Array(PlayParamSchema),
  args: Schema.Array(PluginArgumentSchema),
});

/** A strike of one voice of a drum kit, with its timing and expression. */
export type Hit = typeof HitSchema.Type;

/** Playback of one slice of a chopped sample with its velocity and parameters. */
export const SliceSchema = Schema.Struct({
  ...timedFields,
  sample: Name,
  index: Schema.Int,
  velocity: Share,
  params: Schema.Array(PlayParamSchema),
});

/** Playback of one chopped piece of a sample at a point in the song. */
export type Slice = typeof SliceSchema.Type;

/** Audio edits a song can apply to a track for a stretch of time, such as muting or a tape stop. */
const EditKindSchema = Schema.Literals(["mute", "stutter", "tapestop", "reverse-slice"]);

/** How often an edit repeats, as an interval in ticks and an optional count. */
const RepeatSchema = Schema.Struct({ ticks: Ticks, count: Schema.OptionFromNullOr(Schema.Int) });

/** An audio edit on a track over a time range, optionally repeated, with an optional fade. */
export const EditSchema = Schema.Struct({
  ...timedFields,
  edit: EditKindSchema,
  every: Schema.OptionFromNullOr(RepeatSchema),
  fadeMilliseconds: OptionalNumber,
});

/** An audio edit such as a mute or stutter applied to a track over a time range. */
export type Edit = typeof EditSchema.Type;
