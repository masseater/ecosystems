import { Match, Option, pipe } from "effect";

import type { Effect, PlayParam } from "#/song/index.ts";
import { ticksOf } from "#/ticks.ts";
import {
  decibelsOf,
  hertzOf,
  millisecondsOf,
  ratioOf,
  secondsOf,
  semitonesOf,
  shareOf,
} from "#/units.ts";
import type {
  Chorus,
  Comp,
  Delay,
  Effect as EffectNode,
  Highpass,
  Limit,
  Lowpass,
  Phaser,
  PlayParam as PlayParamNode,
  Reverb,
  Send,
  Width,
} from "#generated/langium/ast.ts";

import { pluginUseOf } from "./plugins.ts";
import type { From } from "./problem.ts";

/**
 * Ratio used when a compressor ratio cannot be read, leaving the signal uncompressed.
 * @hime5 fumx.params.unity-ratio
 */
const UNITY = 1;

/**
 * Zero, the delay time when none is given and the denominator a ratio must avoid.
 * @hime5 fumx.params.none
 */
const NONE = 0;

/** Lifts a unit reader to text that may be absent. */
const optional =
  <Value>(read: (text: string) => Value) =>
  (text: string | undefined): Option.Option<Value> =>
    pipe(Option.fromNullishOr(text), Option.map(read));

/** Reads a time in ms that may be absent. */
const optionalMilliseconds = optional(millisecondsOf);

/** Reads a frequency that may be absent. */
const optionalHertz = optional(hertzOf);

/** Reads a percentage as a fraction of one when it is given. */
const optionalShare = optional(shareOf);

/** Reads which bus a send feeds and how much of the signal goes there. */
export const sendOf: From<Send, { readonly bus: string; readonly amount: number }> = (send) => ({
  bus: send.bus.$refText,
  amount: shareOf(send.amount),
});

/** Reads a high-pass filter's cutoff and resonance. */
const highpassOf: From<Highpass, Effect & PlayParam> = (node) => ({
  kind: "highpass",
  hertz: hertzOf(node.frequency),
  resonance: Option.fromNullishOr(node.resonance),
});

/** Reads a low-pass filter's cutoff, optional sweep target and resonance. */
const lowpassOf: From<Lowpass, Effect & PlayParam> = (node) => ({
  kind: "lowpass",
  hertz: hertzOf(node.frequency),
  targetHertz: optionalHertz(node.target),
  resonance: Option.fromNullishOr(node.resonance),
});

/**
 * Compiles a per-note playback setting, such as transposition, envelope or filter, into song data.
 */
export const playParamOf: From<PlayParamNode, PlayParam> = (node) =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("$type")({
      Semi: (semi): PlayParam => ({ kind: "semi", semitones: semitonesOf(semi.amount) }),
      Rate: (rate): PlayParam => ({ kind: "rate", ratio: rate.amount }),
      Amp: (amp): PlayParam => ({ kind: "amp", ratio: amp.amount }),
      Length: (length): PlayParam => ({
        kind: "length",
        milliseconds: millisecondsOf(length.time),
        seconds: secondsOf(length.time),
      }),
      Attack: (attack): PlayParam => ({
        kind: "attack",
        milliseconds: millisecondsOf(attack.time),
        seconds: secondsOf(attack.time),
      }),
      Release: (release): PlayParam => ({
        kind: "release",
        milliseconds: millisecondsOf(release.time),
        seconds: secondsOf(release.time),
      }),
      Decay: (decay): PlayParam => ({
        kind: "decay",
        milliseconds: millisecondsOf(decay.time),
        seconds: secondsOf(decay.time),
      }),
      Offset: (offset): PlayParam => ({
        kind: "offset",
        milliseconds: millisecondsOf(offset.time),
        seconds: secondsOf(offset.time),
      }),
      Highpass: highpassOf,
      Lowpass: lowpassOf,
      Gain: (gain): PlayParam => ({ kind: "gain", decibels: decibelsOf(gain.amount) }),
      Pan: (pan): PlayParam => ({ kind: "pan", amount: shareOf(pan.amount) }),
      Drive: (drive): PlayParam => ({ kind: "drive", amount: drive.amount }),
      Send: (send): PlayParam => ({ kind: "send", ...sendOf(send) }),
      Reverse: (reverse): PlayParam => ({
        kind: "reverse",
        fromSeconds: Option.map(Option.fromNullishOr(reverse.from), secondsOf),
      }),
    }),
  );

/** Reads a delay time in beats when given, else in milliseconds. */
const delayTimeOf: From<Delay, Extract<Effect, { readonly kind: "delay" }>["time"]> = (delay) =>
  pipe(
    Option.fromNullishOr(delay.beats),
    Option.flatMap(ticksOf),
    Option.match({
      onNone: () => ({
        kind: "milliseconds" as const,
        milliseconds: pipe(
          optionalMilliseconds(delay.time),
          Option.getOrElse(() => NONE),
        ),
      }),
      onSome: (ticks) => ({ kind: "ticks" as const, ticks }),
    }),
  );

/** Reads a compressor ratio such as 4:1 as one number, falling back to no compression. */
const ratioValueOf = (text: string): number =>
  pipe(
    ratioOf(text),
    Option.filter((ratio) => ratio.right !== NONE),
    Option.match({ onNone: () => UNITY, onSome: (ratio) => ratio.left / ratio.right }),
  );

/** Reads a compressor's threshold, ratio, timing and makeup gain. */
const compOf: From<Comp, Effect> = (comp) => ({
  kind: "comp",
  thresholdDecibels: decibelsOf(comp.threshold),
  ratio: ratioValueOf(comp.ratio),
  attackMilliseconds: optionalMilliseconds(comp.attack),
  releaseMilliseconds: optionalMilliseconds(comp.release),
  makeupDecibels: optional(decibelsOf)(comp.makeup),
});

/** Reads a limiter's ceiling, lookahead and release. */
const limitOf: From<Limit, Effect> = (limit) => ({
  kind: "limit",
  ceilingDecibels: decibelsOf(limit.ceiling),
  lookaheadMilliseconds: optionalMilliseconds(limit.lookahead),
  releaseMilliseconds: optionalMilliseconds(limit.release),
});

/** Reads a stereo width amount and the frequency below which the signal stays mono. */
const widthOf: From<Width, Effect> = (width) => ({
  kind: "width",
  amount: shareOf(width.amount),
  monoBelowHertz: optionalHertz(width.monoBelow),
});

/** Reads a chorus's depth, rate, mix and base delay. */
const chorusOf: From<Chorus, Effect> = (chorus) => ({
  kind: "chorus",
  depthMilliseconds: millisecondsOf(chorus.depth),
  rateHertz: hertzOf(chorus.rate),
  mix: shareOf(chorus.mix),
  baseMilliseconds: optionalMilliseconds(chorus.base),
});

/** Reads a phaser's rate, sweep range, feedback and mix. */
const phaserOf: From<Phaser, Effect> = (phaser) => ({
  kind: "phaser",
  rateHertz: hertzOf(phaser.rate),
  lowHertz: hertzOf(phaser.low),
  highHertz: hertzOf(phaser.high),
  feedback: optionalShare(phaser.feedback),
  mix: optionalShare(phaser.mix),
});

/** Reads a reverb's impulse responses, predelay and mix. */
const reverbOf: From<Reverb, Effect> = (reverb) => ({
  kind: "reverb",
  left: reverb.left,
  right: Option.fromNullishOr(reverb.right),
  predelayMilliseconds: optionalMilliseconds(reverb.predelay),
  mix: optionalShare(reverb.mix),
});

/** Reads a delay's time, feedback, filters and ping-pong amount. */
const delayOf: From<Delay, Effect> = (delay) => ({
  kind: "delay",
  time: delayTimeOf(delay),
  feedback: shareOf(delay.feedback),
  lowpassHertz: optionalHertz(delay.lowpass),
  highpassHertz: optionalHertz(delay.highpass),
  pingpong: optionalShare(delay.pingpong),
});

/** Compiles an effect in a channel's chain into song data. */
export const effectOf: From<EffectNode, Effect> = (node) =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("$type")({
      Highpass: highpassOf,
      Lowpass: lowpassOf,
      Gain: (gain): Effect => ({ kind: "gain", decibels: decibelsOf(gain.amount) }),
      Drive: (drive): Effect => ({ kind: "drive", amount: drive.amount }),
      Reverb: reverbOf,
      Delay: delayOf,
      Comp: compOf,
      Chorus: chorusOf,
      Width: widthOf,
      Limit: limitOf,
      Phaser: phaserOf,
      Tremolo: (tremolo): Effect => ({
        kind: "tremolo",
        rateHertz: hertzOf(tremolo.rate),
        depth: shareOf(tremolo.depth),
      }),
      PluginEffect: (effect): Effect => pluginUseOf(effect.use).value,
    }),
  );
