import type { reportFindings } from "@r_masseater/node-repo/findings";
import { Array, Number, Option, Predicate, Record, String, pipe } from "effect";
import type { FlowResult } from "lighthouse";

import type { Gap } from "#/measure-flow/index.ts";

type Finding = Parameters<typeof reportFindings>[0]["findings"][number];

/** @hime5 web-vitals-flow.metrics.passing-score */
const PASSING_SCORE = 0.9;

/** @hime5 web-vitals-flow.metrics.score-digits */
const SCORE_DIGITS = 2;

/** @hime5 web-vitals-flow.metrics.score-base */
const SCORE_BASE = 10;

/** @hime5 web-vitals-flow.metrics.score-one */
const SCORE_ONE = 1;

/** @hime5 web-vitals-flow.metrics.score-scale */
const SCORE_SCALE = SCORE_BASE ** SCORE_DIGITS;

const scoreOf = (score: number): string =>
  (Math.trunc(score * SCORE_SCALE * (SCORE_ONE + globalThis.Number.EPSILON)) / SCORE_SCALE).toFixed(
    SCORE_DIGITS,
  );

/** @hime5 web-vitals-flow.metrics.shift-digits */
const SHIFT_DIGITS = 3;

/** @hime5 web-vitals-flow.metrics.label-width */
const LABEL_WIDTH = 4;

/** @hime5 web-vitals-flow.metrics.value-width */
const VALUE_WIDTH = 9;

/** @hime5 web-vitals-flow.metrics.halves */
const HALVES = 2;

/** @hime5 web-vitals-flow.metrics.lower-middle-offset */
const LOWER_MIDDLE_OFFSET = 1;

/** @hime5 web-vitals-flow.metrics.even-count-remainder */
const EVEN_COUNT_REMAINDER = 0;

const milliseconds = (value: number): string => `${Math.round(value).toString()}ms`;

const unitless = (value: number): string => value.toFixed(SHIFT_DIGITS);

/** @hime5 web-vitals-flow.metrics.lcp-audit */
const LCP_AUDIT = "largest-contentful-paint";

/** @hime5 web-vitals-flow.metrics.cls-audit */
const CLS_AUDIT = "cumulative-layout-shift";

/** @hime5 web-vitals-flow.metrics.metrics */
const METRICS = [
  { audit: LCP_AUDIT, label: "LCP", core: true, format: milliseconds },
  { audit: "interaction-to-next-paint", label: "INP", core: true, format: milliseconds },
  { audit: CLS_AUDIT, label: "CLS", core: true, format: unitless },
  { audit: "first-contentful-paint", label: "FCP", core: false, format: milliseconds },
  { audit: "server-response-time", label: "TTFB", core: false, format: milliseconds },
  { audit: "total-blocking-time", label: "TBT", core: false, format: milliseconds },
] as const;

type Metric = (typeof METRICS)[number];

/** @hime5 web-vitals-flow.metrics.measurement */
interface Measurement {
  readonly metric: Metric;
  readonly value: number;
  readonly score: number;
}

/** @hime5 web-vitals-flow.metrics.step-vitals */
interface StepVitals {
  readonly name: string;
  readonly measurements: readonly Measurement[];
  readonly failures: readonly Finding[];
}

/** @hime5 web-vitals-flow.metrics.no-error */
const NO_ERROR = "NO_ERROR";

/** @hime5 web-vitals-flow.metrics.loading-metrics */
const LOADING = [LCP_AUDIT, CLS_AUDIT] as const;

const missingOf = (
  { name, lhr }: FlowResult.Step,
  audit: (typeof LOADING)[number],
): Option.Option<Finding> => {
  const result = Option.fromNullishOr(lhr.audits[audit]);
  if (Option.exists(result, ({ numericValue }) => Predicate.isNumber(numericValue))) {
    return Option.none();
  }
  const reason = pipe(
    result,
    Option.flatMapNullishOr(({ errorMessage }) => errorMessage),
    Option.getOrElse(() => "it has no value"),
  );
  return Option.some({
    rule: "web-vitals-flow/load",
    file: name,
    message: `${audit} was not measured: ${reason}`,
  });
};

const failuresOf = (step: FlowResult.Step): readonly Finding[] => {
  const failed = Option.fromNullishOr(step.lhr.runtimeError).pipe(
    Option.filter(({ code }) => code !== NO_ERROR),
    Option.map(({ message }) => ({ rule: "web-vitals-flow/load", file: step.name, message })),
  );
  if (Option.isSome(failed) || step.lhr.gatherMode !== "navigation") {
    return Option.toArray(failed);
  }
  return pipe(
    LOADING,
    Array.map((audit) => missingOf(step, audit)),
    Array.getSomes,
  );
};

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
      failures: failuresOf(step),
    })),
  );

const medianOf = (measurements: readonly Measurement[]): Option.Option<Measurement> => {
  if (Array.isReadonlyArrayEmpty(measurements)) {
    return Option.none();
  }
  const sorted = Array.sortWith(measurements, (measurement) => measurement.value, Number.Order);
  const middle = Math.floor(sorted.length / HALVES);
  if (sorted.length % HALVES === EVEN_COUNT_REMAINDER) {
    return Option.all({
      lower: Array.get(sorted, middle - LOWER_MIDDLE_OFFSET),
      upper: Array.get(sorted, middle),
    }).pipe(
      Option.map(({ lower, upper }) => ({
        metric: lower.metric,
        value: (lower.value + upper.value) / HALVES,
        score: (lower.score + upper.score) / HALVES,
      })),
    );
  }
  return Array.get(sorted, middle);
};

const medianStepOf = (name: string, measured: readonly StepVitals[]): StepVitals => ({
  name,
  measurements: pipe(
    METRICS,
    Array.map((metric) =>
      pipe(
        measured,
        Array.flatMap(({ measurements }) => measurements),
        Array.filter((measurement) => measurement.metric === metric),
        medianOf,
      ),
    ),
    Array.getSomes,
  ),
  failures: pipe(
    measured,
    Array.flatMap(({ failures }) => failures),
    Array.dedupeWith((one, other) => one.message === other.message),
  ),
});

const medianVitalsOf = (flows: readonly FlowResult[]): readonly StepVitals[] => {
  const steps = pipe(flows, Array.flatMap(vitalsOf));
  return pipe(
    steps,
    Array.map(({ name }) => name),
    Array.dedupe,
    Array.map((name) =>
      medianStepOf(
        name,
        pipe(
          steps,
          Array.filter((step) => step.name === name),
        ),
      ),
    ),
  );
};

const isPoor = (measurement: Measurement): boolean =>
  measurement.metric.core && measurement.score < PASSING_SCORE;

const findingOf = (step: StepVitals, measurement: Measurement): Finding => ({
  rule: `web-vitals-flow/${String.toLowerCase(measurement.metric.label)}`,
  file: step.name,
  message: `${measurement.metric.label} ${measurement.metric.format(measurement.value)} scored ${scoreOf(measurement.score)}, below the passing score ${scoreOf(PASSING_SCORE)}`,
});

const findingsOf = (steps: readonly StepVitals[]): readonly Finding[] =>
  pipe(
    steps,
    Array.flatMap((step) => [
      ...step.failures,
      ...pipe(
        step.measurements,
        Array.filter(isPoor),
        Array.map((measurement) => findingOf(step, measurement)),
      ),
    ]),
  );

const lineOf = (measurement: Measurement): string => {
  const label = pipe(measurement.metric.label, String.padEnd(LABEL_WIDTH));
  const value = pipe(measurement.metric.format(measurement.value), String.padStart(VALUE_WIDTH));
  return pipe([`  ${label}`, value, `  score ${scoreOf(measurement.score)}`], Array.join(" "));
};

const tableOf = (steps: readonly StepVitals[]): string =>
  pipe(
    steps,
    Array.flatMap((step) => [step.name, ...pipe(step.measurements, Array.map(lineOf))]),
    Array.join("\n"),
  );

const gapLinesOf = (gaps: readonly Gap[]): readonly string[] =>
  pipe(
    gaps,
    Array.groupBy(({ reason }) => reason),
    Record.toEntries,
    Array.flatMap(([reason, found]) => [
      reason,
      ...pipe(
        found,
        Array.map(({ transition }) => `  ${transition}`),
        Array.dedupe,
      ),
    ]),
  );

export const summarize = (
  flows: readonly { readonly result: FlowResult; readonly gaps: readonly Gap[] }[],
): { readonly table: string; readonly findings: readonly Finding[] } => {
  const steps = medianVitalsOf(
    pipe(
      flows,
      Array.map(({ result }) => result),
    ),
  );
  const gaps = pipe(
    flows,
    Array.flatMap((flow) => flow.gaps),
  );
  return {
    table: pipe([tableOf(steps), ...gapLinesOf(gaps)], Array.join("\n")),
    findings: findingsOf(steps),
  };
};
