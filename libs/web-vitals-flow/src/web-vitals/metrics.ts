import { Array, Number, Option, String, pipe } from "effect";
import type { FlowResult } from "lighthouse";

/**
 * Lighthouse score a core web vital must reach to count as good; anything lower fails the run.
 * @hime5 web-vitals-flow.metrics.passing-score
 */
const PASSING_SCORE = 0.9;

/**
 * Decimal places printed for a Lighthouse score in the summary table.
 * @hime5 web-vitals-flow.metrics.score-digits
 */
const SCORE_DIGITS = 2;

/**
 * Decimal places printed for a unitless layout shift value.
 * @hime5 web-vitals-flow.metrics.shift-digits
 */
const SHIFT_DIGITS = 3;

/**
 * Column width the metric abbreviation is padded to so table rows line up.
 * @hime5 web-vitals-flow.metrics.label-width
 */
const LABEL_WIDTH = 4;

/**
 * Column width the formatted measurement is right-aligned in so table rows line up.
 * @hime5 web-vitals-flow.metrics.value-width
 */
const VALUE_WIDTH = 9;

/**
 * Divisor that finds the middle index of sorted runs when taking a median.
 * @hime5 web-vitals-flow.metrics.halves
 */
const HALVES = 2;

/** Formats a timing as whole milliseconds with its unit. */
const milliseconds = (value: number): string => `${Math.round(value).toString()}ms`;

/** Formats a score-like value such as layout shift with a fixed number of decimals. */
const unitless = (value: number): string => value.toFixed(SHIFT_DIGITS);

/**
 * Lighthouse audits reported per step, with their short label, whether they are core web vitals
 * that can fail the run, and how to print them.
 * @hime5 web-vitals-flow.metrics.metrics
 */
const METRICS = [
  { audit: "largest-contentful-paint", label: "LCP", core: true, format: milliseconds },
  { audit: "interaction-to-next-paint", label: "INP", core: true, format: milliseconds },
  { audit: "cumulative-layout-shift", label: "CLS", core: true, format: unitless },
  { audit: "first-contentful-paint", label: "FCP", core: false, format: milliseconds },
  { audit: "server-response-time", label: "TTFB", core: false, format: milliseconds },
  { audit: "total-blocking-time", label: "TBT", core: false, format: milliseconds },
] as const;

/** One reported Lighthouse audit with its label and formatting. */
type Metric = (typeof METRICS)[number];

/** Numeric result and Lighthouse score of one metric in one step. */
interface Measurement {
  readonly metric: Metric;
  readonly value: number;
  readonly score: number;
}

/** Measurements taken during one named step of a user flow. */
interface StepVitals {
  readonly name: string;
  readonly measurements: readonly Measurement[];
}

/** Reads one metric from a flow step's audits, absent when Lighthouse gave no number or score. */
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

/** Collects the measured metrics of every step of one Lighthouse flow run. */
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

/** Takes the middle measurement by value, smoothing out noise across repeated runs. */
const medianOf = (measurements: readonly Measurement[]): Option.Option<Measurement> =>
  pipe(
    measurements,
    Array.sortWith((measurement) => measurement.value, Number.Order),
    (sorted) => pipe(sorted, Array.get(Math.floor(sorted.length / HALVES))),
  );

/** Combines one step across all runs into the median of each of its metrics. */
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

/** Reduces several runs of the same flow to one set of steps holding median measurements. */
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

/** Tells whether a measurement of a core web vital scores below the passing threshold. */
const isPoor = (measurement: Measurement): boolean =>
  measurement.metric.core && measurement.score < PASSING_SCORE;

/** Lists each step and core metric that scored below passing, so the command can fail. */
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

/** Prints one metric as an aligned table row with its value and score. */
const lineOf = (measurement: Measurement): string => {
  const label = pipe(measurement.metric.label, String.padEnd(LABEL_WIDTH));
  const value = pipe(measurement.metric.format(measurement.value), String.padStart(VALUE_WIDTH));
  return pipe(
    [`  ${label}`, value, `  score ${measurement.score.toFixed(SCORE_DIGITS)}`],
    Array.join(" "),
  );
};

/** Prints every step with its metric rows as the human-readable report. */
const tableOf = (steps: readonly StepVitals[]): string =>
  pipe(
    steps,
    Array.flatMap((step) => [step.name, ...pipe(step.measurements, Array.map(lineOf))]),
    Array.join("\n"),
  );

/** Lists the link transitions skipped because no clickable link led to them, under a heading. */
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

/** Turns repeated flow runs into a median report table and the list of failing core metrics. */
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
