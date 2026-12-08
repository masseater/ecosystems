import { Schema } from "effect";

import { Name, OptionalNumber, OptionalShare, Share, Ticks, kind } from "./fields.ts";
import { PluginUseSchema } from "./plugin.ts";

/** @hime5 fumx.sound.duration-fields */
const Duration = { milliseconds: Schema.Finite, seconds: Schema.Finite };

/** @hime5 fumx.sound.send-schema */
export const SendSchema = Schema.Struct({ bus: Name, amount: Share });

/** @hime5 fumx.sound.highpass-schema */
const HighpassSchema = kind("highpass")({ hertz: Schema.Finite, resonance: OptionalNumber });

/** @hime5 fumx.sound.lowpass-schema */
const LowpassSchema = kind("lowpass")({
  hertz: Schema.Finite,
  targetHertz: OptionalNumber,
  resonance: OptionalNumber,
});

/** @hime5 fumx.sound.gain-schema */
const GainSchema = kind("gain")({ decibels: Schema.Finite });

/** @hime5 fumx.sound.drive-schema */
const DriveSchema = kind("drive")({ amount: Schema.Finite });

/** @hime5 fumx.sound.play-param-schema */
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

export type PlayParam = typeof PlayParamSchema.Type;

/** @hime5 fumx.sound.delay-time-schema */
const DelayTimeSchema = Schema.Union([
  kind("ticks")({ ticks: Ticks }),
  kind("milliseconds")({ milliseconds: Schema.Finite }),
]);

/** @hime5 fumx.sound.effect-schema */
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

export type Effect = typeof EffectSchema.Type;
