import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Mixer } from "#/song/index.ts";
import { decibelsOf, shareOf } from "#/units.ts";
import { isAutomation, isPluginEffect } from "#generated/langium/ast.ts";
import type {
  Automation,
  Bus,
  Bar as BarNode,
  Effect,
  Track as TrackNode,
} from "#generated/langium/ast.ts";

import { parameterOf } from "./automation.ts";
import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";

/** Song node that has a channel strip of volume, pan and effects: a bus or a track. */
export type Mixable = Bus | TrackNode;

/**
 * Volume in decibels when a channel leaves it unset, so the signal passes unchanged.
 * @hime5 fumx.mixer.unity-gain
 */
const UNITY = 0;

/**
 * Pan position when a channel leaves it unset.
 * @hime5 fumx.mixer.center-pan
 */
const CENTER = 0;

/**
 * Unit each built-in mixer parameter must be written in when it is automated.
 * @hime5 fumx.mixer.unit-of
 */
const UNIT_OF: Readonly<Record<string, string>> = { volume: "dB", pan: "%" };

/** Reads a channel's volume, pan and mute, defaulting to unity gain at the center. */
export const mixerOf: From<Mixable, Mixer> = (node) => ({
  volumeDecibels: pipe(
    Option.fromNullishOr(node.volume),
    Option.match({ onNone: () => UNITY, onSome: decibelsOf }),
  ),
  pan: pipe(
    Option.fromNullishOr(node.pan),
    Option.match({ onNone: () => CENTER, onSome: shareOf }),
  ),
  muted: node.muted,
});

/** Lists the automatable parameter names an effect adds to a channel. */
const effectParametersOf: From<Effect, readonly string[]> = (effect) => {
  if (!isPluginEffect(effect)) {
    return [Str.toLowerCase(effect.$type)];
  }
  return pipe(
    Option.fromNullishOr(effect.use.plugin.ref),
    Option.match({
      onNone: () => [],
      onSome: (plugin) =>
        pipe(
          plugin.params,
          Arr.map((param) => `${plugin.name}.${param.name}`),
        ),
    }),
  );
};

/** Lists every parameter of a channel that automation may target. */
const parametersOf: From<Mixable, readonly string[]> = (node) => [
  ...Rec.keys(UNIT_OF),
  ...pipe(
    Option.fromNullishOr(node.fx),
    Option.match({
      onNone: () => [],
      onSome: (chain) =>
        pipe(
          chain.effects,
          Arr.flatMap((effect) => effectParametersOf(effect)),
          Arr.dedupe,
        ),
    }),
  ),
];

/** Reports automation endpoints written without the unit their parameter requires. */
const unitProblemsOf: From<Automation, readonly Problem[]> = (automation) =>
  pipe(
    Rec.get(UNIT_OF, automation.parameter),
    Option.match({
      onNone: () => [],
      onSome: (unit) =>
        pipe(
          [
            ["from", automation.from],
            ["to", automation.to],
          ] as const,
          Arr.filter(([, amount]) => !Str.endsWith(unit)(String(amount.value))),
          Arr.map(([property]) =>
            problemAt(automation)(property)(`${automation.parameter} は ${unit} で書きます`),
          ),
        ),
    }),
  );

/** Reports automation of a parameter the target channel lacks, else checks its units. */
const automationProblemsOf: From<Automation, readonly Problem[]> = (automation) =>
  pipe(
    Option.fromNullishOr(automation.target.ref),
    Option.match({
      onNone: () => [],
      onSome: (target) => {
        const parameters = parametersOf(target);
        const parameter = parameterOf(automation);
        if (Arr.contains(parameters, parameter)) {
          return unitProblemsOf(automation);
        }
        return [
          problemAt(automation)("parameter")(
            `${target.name} の ${parameter} は自動化できません。できるのは ${Arr.join(parameters, ", ")} です`,
          ),
        ];
      },
    }),
  );

/** Collects automation problems from every line of every bar. */
export const automationsProblemsOf: From<readonly BarNode[], readonly Problem[]> = (bars) =>
  pipe(
    bars,
    Arr.flatMap((bar) => bar.lines),
    Arr.filter(isAutomation),
    Arr.flatMap(automationProblemsOf),
  );
