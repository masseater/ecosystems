import { Array, Number, Option, String, pipe } from "effect";
import type { FlowResult } from "lighthouse";

/** @hime5 web-vitals-flow.metrics.passing-score Lighthouse score a core web vital must reach to count as good; anything lower fails the run. */
const PASSING_SCORE = 0.9;

/** @hime5 web-vitals-flow.metrics.score-digits Decimal places printed for a Lighthouse score in the summary table. */
const SCORE_DIGITS = 2;

/** @hime5 web-vitals-flow.metrics.shift-digits Decimal places printed for a unitless layout shift value. */
const SHIFT_DIGITS = 3;

/** @hime5 web-vitals-flow.metrics.label-width Column width the metric abbreviation is padded to so table rows line up. */
const LABEL_WIDTH = 4;

/** @hime5 web-vitals-flow.metrics.value-width Column width the formatted measurement is right-aligned in so table rows line up. */
const VALUE_WIDTH = 9;

/** @hime5 web-vitals-flow.metrics.halves Divisor that finds the middle index of sorted runs when taking a median. */
const HALVES = 2;

const milliseconds = (value: number): string => `${Math.round(value).toString()}ms`;

const unitless = (value: number): string => value.toFixed(SHIFT_DIGITS);

/** @hime5 web-vitals-flow.metrics.metrics Lighthouse audits reported per step, with their short label, whether they are core web vitals that can fail the run, and how to print them. */
const METRICS = [
  { audit: "largest-contentful-paint", label: "LCP", core: true, format: milliseconds },
  { audit: "interaction-to-next-paint", label: "INP", core: true, format: milliseconds },
  { audit: "cumulative-layout-shift", label: "CLS", core: true, format: unitless },
  { audit: "first-contentful-paint", label: "FCP", core: false, format: milliseconds },
  { audit: "server-response-time", label: "TTFB", core: false, format: milliseconds },
  { audit: "total-blocking-time", label: "TBT", core: false, format: milliseconds },
] as const;

type Metric = (typeof METRICS)[number];

interface Measurement {
  readonly metric: Metric;
  readonly value: number;
  readonly score: number;
}

interface StepVitals {
  readonly name: string;
  readonly measurements: readonly Measurement[];
}

const measurementOf = (step: FlowResult.Step, metric: Metric): Option.Option<Measurement> =>
  Option.fromNullishOr(step.lhr.audits[metric.audit]).pipe(
    Option.flatMap((result) =>
      Option.all({
        value: Option.fromNullishOr(result.numericValue),
        score: Option.fromNullishOr(result.score),
      }),
    ),
    Option.map(({ value, score }) => ({ metric, value, score })),
  );

const vitalsOf = (flow: FlowResult): readonly StepVitals[] =>
  pipe(
    flow.steps,
    Array.map((step) => ({
      name: step.name,
      measurements: pipe(
        METRICS,
        Array.map((metric) => measurementOf(step, metric)),
        Array.getSomes,
      ),
    })),
  );

const medianOf = (measurements: readonly Measurement[]): Option.Option<Measurement> =>
  pipe(
    measurements,
    Array.sortWith((measurement) => measurement.value, Number.Order),
    (sorted) => pipe(sorted, Array.get(Math.floor(sorted.length / HALVES))),
  );

const medianStepOf = (runs: readonly (readonly StepVitals[])[], step: StepVitals): StepVitals => ({
  name: step.name,
  measurements: pipe(
    step.measurements,
    Array.map(({ metric }) =>
      pipe(
        runs,
        Array.flatMap((steps) =>
          pipe(
            steps,
            Array.findFirst((candidate) => candidate.name === step.name),
            Option.flatMap((candidate) =>
              pipe(
                candidate.measurements,
                Array.findFirst((measured) => measured.metric === metric),
              ),
            ),
            Option.toArray,
          ),
        ),
        medianOf,
      ),
    ),
    Array.getSomes,
  ),
});

const medianVitalsOf = (flows: readonly FlowResult[]): readonly StepVitals[] => {
  const runs = pipe(
    flows,
    Array.map((flow) => vitalsOf(flow)),
  );
  return pipe(
    Array.head(runs),
    Option.match({
      onNone: () => [],
      onSome: (first) =>
        pipe(
          first,
          Array.map((step) => medianStepOf(runs, step)),
        ),
    }),
  );
};

const isPoor = (measurement: Measurement): boolean =>
  measurement.metric.core && measurement.score < PASSING_SCORE;

const failuresOf = (steps: readonly StepVitals[]): readonly string[] =>
  pipe(
    steps,
    Array.flatMap((step) =>
      pipe(
        step.measurements,
        Array.filter(isPoor),
        Array.map((measurement) => `${step.name}: ${measurement.metric.label}`),
      ),
    ),
  );

const lineOf = (measurement: Measurement): string => {
  const label = pipe(measurement.metric.label, String.padEnd(LABEL_WIDTH));
  const value = pipe(measurement.metric.format(measurement.value), String.padStart(VALUE_WIDTH));
  return pipe(
    [`  ${label}`, value, `  score ${measurement.score.toFixed(SCORE_DIGITS)}`],
    Array.join(" "),
  );
};

const tableOf = (steps: readonly StepVitals[]): string =>
  pipe(
    steps,
    Array.flatMap((step) => [step.name, ...pipe(step.measurements, Array.map(lineOf))]),
    Array.join("\n"),
  );

const unclickableOf = (transitions: readonly string[]): readonly string[] =>
  Array.match(Array.dedupe(transitions), {
    onEmpty: () => [],
    onNonEmpty: (skipped) => [
      "Not measured: no clickable link",
      ...pipe(
        skipped,
        Array.map((transition) => `  ${transition}`),
      ),
    ],
  });

export const summarize = (
  flows: readonly { readonly result: FlowResult; readonly unclickable: readonly string[] }[],
): { readonly table: string; readonly failures: readonly string[] } => {
  const steps = medianVitalsOf(
    pipe(
      flows,
      Array.map(({ result }) => result),
    ),
  );
  const unclickable = pipe(
    flows,
    Array.flatMap((flow) => flow.unclickable),
  );
  return {
    table: pipe([tableOf(steps), ...unclickableOf(unclickable)], Array.join("\n")),
    failures: failuresOf(steps),
  };
};
