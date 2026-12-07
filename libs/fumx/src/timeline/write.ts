import { Array as Arr, Option, pipe } from "effect";

import type { From } from "#/from.ts";
import { fractionOf } from "#/ticks.ts";

import { quoted } from "./cells.ts";
import { controlLinesOf } from "./control-lines.ts";
import type { Timeline } from "./events.ts";
import { barsOf, bpmText } from "./layout.ts";
import type { LaidBar, LaidTempo } from "./layout.ts";
import { automationLinesOf, busLineOf, trackMixWords } from "./mix-lines.ts";
import { planOf } from "./plan.ts";
import type { Plan, PlannedPart } from "./plan.ts";
import { voiceLinesOf } from "./voice-lines.ts";

/**
 * Most tempo steps a bar may have and still be written with its tempo in the bar header.
 * @hime5 fumx.write.single
 */
const SINGLE = 1;

/**
 * Leading whitespace for lines nested inside a bar or kit block of the written song.
 * @hime5 fumx.write.indent
 */
const INDENT = "  ";

/**
 * The fumx text produced from a timeline, together with the track plan and bar layout it was
 * written from.
 */
export interface Written {
  readonly text: string;
  readonly plan: Plan;
  readonly bars: readonly LaidBar[];
}

/**
 * Meter and tempo in effect after the last written bar, so a bar header repeats them only when they
 * change.
 */
interface Previous {
  readonly meter: Option.Option<string>;
  readonly microseconds: Option.Option<number>;
}

/**
 * State before the first bar, with no meter or tempo written yet so the first bar states both.
 * @hime5 fumx.write.start
 */
const START: Previous = { meter: Option.none(), microseconds: Option.none() };

/** Tells whether a tempo step glides toward another tempo. */
const isRamp: From<LaidTempo, boolean> = (step) => Option.isSome(step.target);

/** Writes one tempo step of a bar as its tempo, optional ramp target and length. */
const stepText: From<LaidTempo, string> = (step) => {
  const ramp = Option.match(step.target, {
    onNone: () => "",
    onSome: (target) => ` -> ${bpmText(target)}`,
  });
  return `${bpmText(step.microseconds)}${ramp} ${fractionOf(step.length)}`;
};

/** Tells whether a bar keeps one tempo throughout, so the tempo fits in its header. */
const isSteady: From<LaidBar, boolean> = (bar) =>
  bar.tempo.length <= SINGLE && !pipe(bar.tempo, Arr.some(isRamp));

/**
 * Writes the in-bar tempo line for a bar whose tempo changes or ramps, and nothing for a steady
 * bar.
 */
const tempoLineOf: From<LaidBar, Option.Option<string>> = (bar) => {
  if (isSteady(bar)) {
    return Option.none();
  }
  const steps = pipe(bar.tempo, Arr.map(stepText));
  return Option.some(`tempo: ${Arr.join(steps, ", ")}`);
};

/**
 * Tells whether a value differs from the earlier one, counting a missing earlier value as
 * different.
 */
const differs =
  <Value>(previous: Option.Option<Value>): From<Value, boolean> =>
  (current) =>
    Option.match(previous, { onNone: () => true, onSome: (value) => value !== current });

/**
 * Writes the header tempo word of a steady bar when it differs from the tempo already in effect.
 */
const headerTempoOf =
  (previous: Previous): From<LaidBar, readonly string[]> =>
  (bar) =>
    pipe(
      Arr.head(bar.tempo),
      Option.filter(() => isSteady(bar)),
      Option.map((step) => step.microseconds),
      Option.filter(differs(previous.microseconds)),
      Option.map((microseconds) => `tempo ${bpmText(microseconds)}`),
      Option.toArray,
    );

/** Writes the opening line of a bar with its meter, tempo and markers when they change. */
const barHeadOf =
  (previous: Previous): From<LaidBar, string> =>
  (bar) => {
    const meter = pipe(
      Option.some(bar.meter),
      Option.filter(differs(previous.meter)),
      Option.map((current) => `meter ${current}`),
      Option.toArray,
    );
    const mark = pipe(
      Option.some(bar.marks),
      Option.filter(Arr.isReadonlyArrayNonEmpty),
      Option.map((marks) => `mark ${quoted(Arr.join(marks, " / "))}`),
      Option.toArray,
    );
    return Arr.join(["bar", ...meter, ...headerTempoOf(previous)(bar), ...mark, "{"], " ");
  };

/**
 * Writes the lines inside a bar: its tempo line, then the voices, controls and automation of every
 * part.
 */
const barBodyOf: From<Plan, From<LaidBar, readonly string[]>> = (plan) => (bar) => [
  ...Option.toArray(tempoLineOf(bar)),
  ...pipe(
    plan.parts,
    Arr.flatMap((planned) => [
      ...voiceLinesOf({ plan, bar })(planned),
      ...controlLinesOf(bar)(planned),
      ...automationLinesOf(bar)(planned),
    ]),
  ),
];

/** Accumulated output lines and the meter and tempo in effect while bars are written in order. */
interface Walk {
  readonly lines: readonly string[];
  readonly previous: Previous;
}

/** Meter and tempo in effect once a bar ends, taking a ramp's target as the tempo reached. */
const afterBar: From<LaidBar, Previous> = (bar) => ({
  meter: Option.some(bar.meter),
  microseconds: pipe(
    Arr.last(bar.tempo),
    Option.map((step) => Option.getOrElse(step.target, () => step.microseconds)),
  ),
});

/**
 * Appends one bar block to the output and carries forward the meter and tempo it leaves in effect.
 */
const walkStep: From<Plan, (walk: Walk, bar: LaidBar) => Walk> =
  (plan) =>
  ({ lines, previous }, bar) => ({
    lines: [
      ...lines,
      "",
      barHeadOf(previous)(bar),
      ...pipe(
        barBodyOf(plan)(bar),
        Arr.map((line) => `${INDENT}${line}`),
      ),
      "}",
    ],
    previous: afterBar(bar),
  });

/** Declares each General MIDI program the song uses as an instrument of the gm plugin. */
const instrumentLinesOf: From<Plan, readonly string[]> = (plan) =>
  pipe(
    Arr.fromIterable(plan.instruments),
    Arr.map(([program, name]) => `instrument ${name} plugin gm program ${String(program)}`),
  );

/**
 * Declares the General MIDI drum kit with one sample per drum voice used, or nothing when no part
 * plays drums.
 */
const kitLinesOf: From<Plan, readonly string[]> = (plan) => {
  if (plan.drumVoices.size < SINGLE) {
    return [];
  }
  const voices = pipe(
    Arr.fromIterable(plan.drumVoices.values()),
    Arr.map((name) => `${INDENT}${name} ${quoted(`gm-drums/${name}.flac`)}`),
  );
  return ["kit gm-drums {", ...voices, "}"];
};

/** Words naming what a track plays: the drum kit for a drum part, otherwise its instrument. */
const sourceWordsOf: From<PlannedPart, readonly string[]> = (planned) => {
  if (planned.source.kind === "kit") {
    return ["kit gm-drums role drums"];
  }
  return [`instrument ${planned.source.instrument}`];
};

/** Writes the track declaration of a part with its name, sound source and mixer settings. */
const trackLineOf =
  (plan: Plan): From<PlannedPart, string> =>
  (planned) =>
    Arr.join(
      [
        "track",
        planned.name,
        ...sourceWordsOf(planned),
        ...trackMixWords({ mix: planned.mix, buses: plan.buses }),
      ],
      " ",
    );

/** What the song header is written from: the track plan and the song title. */
interface Heading {
  readonly plan: Plan;
  readonly title: string;
}

/** Writes everything before the bars: title, plugin, instruments, kit, buses and tracks. */
const headerOf: From<Heading, readonly string[]> = ({ plan, title }) => [
  `song ${quoted(title)}`,
  "",
  'plugin gm from "./gm.ts" { program: number = 0 }',
  "",
  ...instrumentLinesOf(plan),
  ...kitLinesOf(plan),
  "",
  ...pipe(plan.buses, Arr.map(busLineOf)),
  ...pipe(plan.parts, Arr.map(trackLineOf(plan))),
];

/** A timeline to write as fumx together with the title to give the song. */
export interface WriteInput {
  readonly timeline: Timeline;
  readonly title: string;
}

/**
 * Turns a timeline read from MIDI into fumx source text, returning the plan and bars used so
 * callers can report on them.
 */
export const writeFumx: From<WriteInput, Written> = ({ timeline, title }) => {
  const plan = planOf(timeline);
  const bars = barsOf(timeline);
  const walked = Arr.reduce(
    bars,
    { lines: headerOf({ plan, title }), previous: START },
    walkStep(plan),
  );
  return { text: `${Arr.join(walked.lines, "\n")}\n`, plan, bars };
};
