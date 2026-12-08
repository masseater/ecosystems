import { Array as Arr, Number as Num, Option, pipe } from "effect";

import type { Meter, Tempo } from "#/song/index.ts";
import { partsOf } from "#/ticks.ts";
import { barsOf, bpmOf } from "#/units.ts";
import type { Meter as MeterNode, Tempo as TempoNode } from "#generated/langium/ast.ts";

import { problemAt } from "./problem.ts";
import type { Compiled, From } from "./problem.ts";

/** Reports beat groupings whose sum disagrees with the time signature's numerator. */
const groupingProblemsOf: From<MeterNode, Compiled<Meter>["problems"]> = (node) => {
  const sum = Num.sumAll(node.groups);
  return pipe(
    partsOf(node.signature),
    Option.filter(({ numerator }) => Arr.isReadonlyArrayNonEmpty(node.groups) && sum !== numerator),
    Option.map(({ numerator }) =>
      problemAt(node)("groups")(
        `拍の区切りの合計は ${String(sum)} で、${node.signature} の ${String(numerator)} と合いません`,
      ),
    ),
    Option.toArray,
  );
};

/** Reads a time signature and its beat groupings, reporting a signature that cannot be parsed. */
export const meterOf: From<MeterNode, Compiled<Option.Option<Meter>>> = (node) =>
  Option.match(partsOf(node.signature), {
    onNone: () => ({
      value: Option.none(),
      problems: [problemAt(node)("signature")(`${node.signature} は拍子として読めません`)],
    }),
    onSome: (parts) => ({
      value: Option.some({ ...parts, groups: node.groups }),
      problems: groupingProblemsOf(node),
    }),
  });

/** Reads a tempo marking with its optional ramp towards a target over some bars. */
export const tempoOf: From<TempoNode, Tempo> = (node) => ({
  bpm: bpmOf(node.bpm),
  ramp: pipe(
    Option.all({
      target: Option.fromNullishOr(node.target),
      span: Option.fromNullishOr(node.span),
    }),
    Option.map(({ target, span }) => ({ bpm: bpmOf(target), bars: barsOf(span) })),
  ),
});

/**
 * Bars left in a ramp when it reaches its target on the next bar.
 * @hime5 fumx.meter.last-bar
 */
const LAST_BAR = 1;

/**
 * Advances a tempo ramp by one bar, moving linearly towards its target and ending it on the last
 * bar.
 */
export const tempoAfter: From<Tempo, Tempo> = (tempo) =>
  Option.match(tempo.ramp, {
    onNone: () => tempo,
    onSome: (ramp): Tempo => {
      if (ramp.bars <= LAST_BAR) {
        return { bpm: ramp.bpm, ramp: Option.none() };
      }
      return {
        bpm: tempo.bpm + (ramp.bpm - tempo.bpm) / ramp.bars,
        ramp: Option.some({ bpm: ramp.bpm, bars: ramp.bars - LAST_BAR }),
      };
    },
  });
