import { Array as Arr, Match, Option, pipe } from "effect";

import type { Bar, Meter, Song, Tempo } from "#/song/index.ts";
import { TICKS_PER_WHOLE, fractionOf } from "#/ticks.ts";
import { isVoiceLine } from "#generated/langium/ast.ts";
import type { Bar as BarNode, VoiceLine } from "#generated/langium/ast.ts";

import {
  barAutomationsOf,
  barControlsOf,
  barTempoStepsOf,
  lineTempoOf,
  tempoAfterBar,
  tempoLineProblemsOf,
} from "./bar-lines.ts";
import type { Item } from "./items.ts";
import { STRAIGHT, lineOf } from "./line.ts";
import { meterOf, tempoOf } from "./meter.ts";
import { problemAt, problemsOf } from "./problem.ts";
import type { Compiled, From, Problem } from "./problem.ts";
import { voiceOf } from "./voices.ts";

/**
 * Tick position where the first bar starts.
 * @hime5 fumx.bars.song-start
 */
const NONE = 0;

/**
 * Number of the first bar, since bars are counted from one.
 * @hime5 fumx.bars.first-bar
 */
const FIRST = 1;

/** Event from a voice line placed at its track, line, bar and absolute tick. */
export interface PlacedItem {
  readonly item: Item;
  readonly track: string;
  readonly line: number;
  readonly bar: number;
  readonly start: number;
}

/** Bar with its settings and the events, automations and controls placed in it. */
export interface BarResult {
  readonly bar: Bar;
  readonly items: readonly PlacedItem[];
  readonly automations: Song["automations"];
  readonly controls: Song["controls"];
}

/** Meter, tempo and start position handed from one bar to the next. */
interface Carry {
  readonly meter: Option.Option<Meter>;
  readonly tempo: Option.Option<Tempo>;
  readonly start: number;
}

/** Position and context a voice line is placed in. */
interface Where {
  readonly kits: Song["kits"];
  readonly bar: number;
  readonly start: number;
  readonly length: number;
  readonly line: number;
}

/** Meter and tempo in force for a bar. */
interface Settings {
  readonly meter: Meter;
  readonly tempo: Tempo;
}

/** Reports a voice line whose events add up to more or less than the bar's length. */
const lengthProblemsOf =
  (lengths: {
    readonly length: number;
    readonly bar: number;
  }): From<VoiceLine, readonly Problem[]> =>
  (line) => {
    if (lengths.length === lengths.bar) {
      return [];
    }
    const name = Option.match(Option.fromNullishOr(line.track), {
      onNone: () => "master",
      onSome: (track) => track.$refText,
    });
    const gap = fractionOf(Math.abs(lengths.bar - lengths.length));
    const verdict = Match.value(lengths.length < lengths.bar).pipe(
      Match.when(true, () => `${gap} 足りません`),
      Match.orElse(() => `${gap} 多すぎます`),
    );
    return [
      problemAt(line)("events")(
        `${name} の合計は ${fractionOf(lengths.length)} で、この小節の ${fractionOf(lengths.bar)} に ${verdict}`,
      ),
    ];
  };

/** Places the events of one voice line at absolute positions in its bar. */
const placedOf =
  (where: Where): From<VoiceLine, Compiled<readonly PlacedItem[]>> =>
  (line) =>
    Option.match(voiceOf(where.kits)(line), {
      onNone: () => ({ value: [], problems: [] }),
      onSome: ({ track, kind }) => {
        const result = lineOf({ kind, scale: STRAIGHT })(line.events);
        return {
          value: pipe(
            result.value.items,
            Arr.map((item) => ({
              item,
              track,
              line: where.line,
              bar: where.bar,
              start: where.start + item.offset,
            })),
          ),
          problems: [
            ...result.problems,
            ...lengthProblemsOf({ length: result.value.length, bar: where.length })(line),
          ],
        };
      },
    });

/**
 * Works out the meter and tempo of a bar from what it writes or what the previous bar carried,
 * reporting a first bar that sets neither.
 */
const settingsOf =
  (carry: Carry): From<BarNode, Compiled<Option.Option<Settings>>> =>
  (node) => {
    const meter = Option.match(Option.fromNullishOr(node.meter), {
      onNone: () => ({ value: carry.meter, problems: [] }),
      onSome: meterOf,
    });
    const tempo = pipe(
      Option.fromNullishOr(node.tempo),
      Option.map(tempoOf),
      Option.orElse(() => lineTempoOf(node)),
      Option.orElse(() => carry.tempo),
    );
    const missing = (property: string, value: Option.Option<unknown>): readonly Problem[] =>
      Option.match(value, {
        onNone: () => [problemAt(node)(property)(`最初の小節には ${property} を書きます`)],
        onSome: () => [],
      });
    return {
      value: Option.all({ meter: meter.value, tempo }),
      problems: [
        ...meter.problems,
        ...missing("meter", meter.value),
        ...missing("tempo", tempo),
        ...tempoLineProblemsOf(node),
      ],
    };
  };

/**
 * Reads a bar's voice lines, tempo steps, automations and controls once its meter and tempo are
 * known.
 */
const contentOf =
  (where: Omit<Where, "line" | "length">, settings: Settings): From<BarNode, Compiled<BarResult>> =>
  (node) => {
    const length = (TICKS_PER_WHOLE * settings.meter.numerator) / settings.meter.denominator;
    const lines = pipe(
      node.lines,
      Arr.filter(isVoiceLine),
      Arr.map((line, index) => placedOf({ ...where, length, line: index })(line)),
    );
    const tempoSteps = barTempoStepsOf(length)(node);
    const controls = barControlsOf({ bar: where.bar, start: where.start, length })(node);
    return {
      value: {
        bar: {
          index: where.bar,
          start: where.start,
          length,
          ...settings,
          tempoSteps: tempoSteps.value,
          section: Option.fromNullishOr(node.section),
          mark: Option.fromNullishOr(node.mark),
        },
        items: pipe(
          lines,
          Arr.flatMap((line) => line.value),
        ),
        automations: barAutomationsOf({ bar: where.bar, start: where.start })(node),
        controls: controls.value,
      },
      problems: [...problemsOf(lines), ...tempoSteps.problems, ...controls.problems],
    };
  };

/**
 * Progress while reading bars in order: what carries to the next bar, the bars read so far and
 * their problems.
 */
interface Walk {
  readonly carry: Carry;
  readonly bars: readonly BarResult[];
  readonly problems: readonly Problem[];
}

/**
 * State before the first bar, with no meter or tempo yet and time at zero.
 * @hime5 fumx.bars.walk-start
 */
const START: Walk = {
  carry: { meter: Option.none(), tempo: Option.none(), start: NONE },
  bars: [],
  problems: [],
};

/** Reducer step that moves a state forward by one node. */
type Step<State, Node> = (state: State, node: Node) => State;

/** Reads one bar and carries its meter, tempo and end position to the next. */
const stepOf =
  (kits: Song["kits"]): Step<Walk, BarNode> =>
  (state, node) => {
    const settings = settingsOf(state.carry)(node);
    return Option.match(settings.value, {
      onNone: () => ({ ...state, problems: [...state.problems, ...settings.problems] }),
      onSome: (barSettings) => {
        const where = { kits, bar: state.bars.length + FIRST, start: state.carry.start };
        const content = contentOf(where, barSettings)(node);
        const { bar } = content.value;
        return {
          carry: {
            meter: Option.some(bar.meter),
            tempo: Option.some(tempoAfterBar(bar)),
            start: bar.start + bar.length,
          },
          bars: [...state.bars, content.value],
          problems: [...state.problems, ...settings.problems, ...content.problems],
        };
      },
    });
  };

/** Reads a song's evaluated bars in order into placed bars with their problems. */
export const barsOfSong =
  (kits: Song["kits"]): From<readonly BarNode[], Compiled<readonly BarResult[]>> =>
  (nodes) => {
    const walk = Arr.reduce(nodes, START, stepOf(kits));
    return { value: walk.bars, problems: walk.problems };
  };
