import { Schema } from "effect";

import { Name, OptionalNumber, OptionalShare, Share, Ticks, kind } from "./fields.ts";
import { PluginUseSchema } from "./plugin.ts";

/**
 * Fields of a time length given both in milliseconds and in seconds.
 * @hime5 fumx.sound.duration-fields
 */
const Duration = { milliseconds: Schema.Finite, seconds: Schema.Finite };

/** How much of a track or bus goes to a mix bus. */
export const SendSchema = Schema.Struct({ bus: Name, amount: Share });

/** Highpass filter with its cutoff and optional resonance. */
const HighpassSchema = kind("highpass")({ hertz: Schema.Finite, resonance: OptionalNumber });

/**
 * Lowpass filter with its cutoff, an optional target cutoff to sweep to, and optional resonance.
 */
const LowpassSchema = kind("lowpass")({
  hertz: Schema.Finite,
  targetHertz: OptionalNumber,
  resonance: OptionalNumber,
});

/** Level change in decibels. */
const GainSchema = kind("gain")({ decibels: Schema.Finite });

/** Saturation by a given amount. */
const DriveSchema = kind("drive")({ amount: Schema.Finite });

/**
 * Parameters that shape how a sample or voice is played, such as pitch, level, rate, length and
 * envelope.
 */
export const PlayParamSchema = Schema.Union([
  kind("semi")({ semitones: Schema.Finite }),
  kind("amp")({ ratio: Schema.Finite }),
  kind("rate")({ ratio: Schema.Finite }),
  kind("length")(Duration),
  kind("attack")(Duration),
  kind("release")(Duration),
  kind("decay")(Duration),
  kind("offset")(Duration),
  HighpassSchema,
  LowpassSchema,
  GainSchema,
  kind("pan")({ amount: Share }),
  DriveSchema,
  kind("send")({ bus: Name, amount: Share }),
  kind("reverse")({ fromSeconds: OptionalNumber }),
]);

/** A parameter shaping how one sound is played. */
export type PlayParam = typeof PlayParamSchema.Type;

/** Delay time, either in ticks so it follows the tempo or in milliseconds. */
const DelayTimeSchema = Schema.Union([
  kind("ticks")({ ticks: Ticks }),
  kind("milliseconds")({ milliseconds: Schema.Finite }),
]);

/** Effects a track or bus can run its sound through, such as filters, reverb and delay. */
export const EffectSchema = Schema.Union([
  HighpassSchema,
  LowpassSchema,
  GainSchema,
  DriveSchema,
  kind("reverb")({
    left: Schema.String,
    right: Schema.OptionFromNullOr(Schema.String),
    predelayMilliseconds: OptionalNumber,
    mix: OptionalShare,
  }),
  kind("delay")({
    time: DelayTimeSchema,
    feedback: Share,
    lowpassHertz: OptionalNumber,
    highpassHertz: OptionalNumber,
    pingpong: OptionalShare,
  }),
  kind("comp")({
    thresholdDecibels: Schema.Finite,
    ratio: Schema.Finite,
    attackMilliseconds: OptionalNumber,
    releaseMilliseconds: OptionalNumber,
    makeupDecibels: OptionalNumber,
  }),
  kind("chorus")({
    depthMilliseconds: Schema.Finite,
    rateHertz: Schema.Finite,
    mix: Share,
    baseMilliseconds: OptionalNumber,
  }),
  kind("width")({ amount: Share, monoBelowHertz: OptionalNumber }),
  kind("limit")({
    ceilingDecibels: Schema.Finite,
    lookaheadMilliseconds: OptionalNumber,
    releaseMilliseconds: OptionalNumber,
  }),
  kind("phaser")({
    rateHertz: Schema.Finite,
    lowHertz: Schema.Finite,
    highHertz: Schema.Finite,
    feedback: OptionalShare,
    mix: OptionalShare,
  }),
  kind("tremolo")({ rateHertz: Schema.Finite, depth: Share }),
  PluginUseSchema,
]);

/** An effect in the chain of a track or bus. */
export type Effect = typeof EffectSchema.Type;
