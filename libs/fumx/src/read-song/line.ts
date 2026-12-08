import { Array as Arr, Match, Option, pipe } from "effect";

import { ticksOf } from "#/ticks.ts";
import { ratioOf } from "#/units.ts";
import type { Event, Rest, Sounding } from "#generated/langium/ast.ts";

import { nudgeOf, nudgeSecondsOf } from "./attributes.ts";
import { headItemsOf } from "./heads.ts";
import type { Item, LineKind } from "./items.ts";
import { problemAt } from "./problem.ts";
import type { Combine, Compiled, From } from "./problem.ts";
import { sourceOf } from "./source.ts";

/**
 * Zero length or offset, used for a line that has no duration yet.
 * @hime5 fumx.line.none
 */
const NONE = 0;

/**
 * Unit factor of a ratio that leaves durations unchanged.
 * @hime5 fumx.line.full
 */
const FULL = 1;

/** Items placed on a line together with the total ticks the line spans. */
export interface LineResult {
  readonly items: readonly Item[];
  readonly length: number;
}

/** Tuplet ratio that durations are multiplied by, as numerator and denominator. */
export interface Scale {
  readonly times: number;
  readonly over: number;
}

/** What kind of track a line plays and the tuplet ratio currently in force. */
export interface LineSetting {
  readonly kind: LineKind;
  readonly scale: Scale;
}

/**
 * Ratio for notes outside any tuplet, leaving their written durations as they are.
 * @hime5 fumx.line.straight
 */
export const STRAIGHT: Scale = { times: FULL, over: FULL };

/**
 * Starting point when joining events, with nothing placed and no problems.
 * @hime5 fumx.line.empty
 */
const EMPTY: Compiled<LineResult> = { value: { items: [], length: NONE }, problems: [] };

/**
 * Converts a note or rest duration to ticks under the tuplet ratio, reporting when it cannot be
 * expressed in whole ticks.
 */
const durationOf =
  (scale: Scale): From<Sounding | Rest, Compiled<number>> =>
  (node) =>
    pipe(
      Option.fromNullishOr(node.duration),
      Option.flatMap(ticksOf),
      Option.map((ticks) => (ticks * scale.over) / scale.times),
      Option.filter(Number.isInteger),
      Option.match({
        onNone: () => ({
          value: NONE,
          problems: [
            problemAt(node)("duration")(
              `${node.duration ?? "計算した音価"} は細かすぎて表せません`,
            ),
          ],
        }),
        onSome: (ticks) => ({ value: ticks, problems: [] }),
      }),
    );

/** Joins two line fragments end to end, shifting the second's items past the first's length. */
const append: Combine<Compiled<LineResult>> = (left, right) => ({
  value: {
    items: [
      ...left.value.items,
      ...pipe(
        right.value.items,
        Arr.map((item) => ({ ...item, offset: item.offset + left.value.length })),
      ),
    ],
    length: left.value.length + right.value.length,
  },
  problems: [...left.problems, ...right.problems],
});

/** Turns a rest into silence of its scaled length on the line. */
const restOf =
  (scale: Scale): From<Rest, Compiled<LineResult>> =>
  (rest) => {
    const length = durationOf(scale)(rest);
    return { value: { items: [], length: length.value }, problems: length.problems };
  };

/**
 * Turns a sounding event into the items its head produces, placed at the line start with nudges and
 * source position.
 */
const soundingOf =
  (kind: LineKind, scale: Scale): From<Sounding, Compiled<LineResult>> =>
  (sounding) => {
    const length = durationOf(scale)(sounding);
    const items = headItemsOf({
      kind,
      placed: {
        offset: NONE,
        length: length.value,
        nudgeMilliseconds: nudgeOf(sounding.attributes),
        nudgeSeconds: nudgeSecondsOf(sounding.attributes),
        ...sourceOf(sounding),
      },
    })(sounding);
    return {
      value: { items: items.value, length: length.value },
      problems: [...length.problems, ...items.problems],
    };
  };

/**
 * Lays out a sequence of events one after another, entering tuplets with a compounded ratio and
 * reporting each loops left unexpanded.
 */
export const lineOf =
  ({ kind, scale }: LineSetting): From<readonly Event[], Compiled<LineResult>> =>
  (events) =>
    Arr.reduce(
      pipe(
        events,
        Arr.map((event) =>
          Match.value(event).pipe(
            Match.discriminatorsExhaustive("$type")({
              Rest: restOf(scale),
              Sounding: soundingOf(kind, scale),
              Each: (each) => ({
                value: { items: [], length: NONE },
                problems: [problemAt(each)("items")("each を展開できませんでした")],
              }),
              Tuplet: (tuplet) =>
                Option.match(ratioOf(tuplet.ratio), {
                  onNone: () => ({
                    value: { items: [], length: NONE },
                    problems: [
                      problemAt(tuplet)("ratio")(`${tuplet.ratio} は連符の比として読めません`),
                    ],
                  }),
                  onSome: (ratio) =>
                    lineOf({
                      kind,
                      scale: { times: scale.times * ratio.left, over: scale.over * ratio.right },
                    })(tuplet.events),
                }),
            }),
          ),
        ),
      ),
      EMPTY,
      append,
    );
