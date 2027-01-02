import { Array, Predicate, Result, Schema } from "effect";
import type { FlowResult } from "lighthouse";
import { expect, test } from "vite-plus/test";

import { summarize } from "./metrics.ts";

/** @hime5 web-vitals-flow.test.metrics.lcp-fast */
const LCP_FAST = 1000;

/** @hime5 web-vitals-flow.test.metrics.lcp-average */
const LCP_AVERAGE = 2000;

/** @hime5 web-vitals-flow.test.metrics.lcp-slow */
const LCP_SLOW = 3000;

/** @hime5 web-vitals-flow.test.metrics.lcp-slowest */
const LCP_SLOWEST = 4000;

/** @hime5 web-vitals-flow.test.metrics.score-low */
const SCORE_LOW = 0.4;

/** @hime5 web-vitals-flow.test.metrics.score-good */
const SCORE_GOOD = 0.8;

/** @hime5 web-vitals-flow.test.metrics.score-high */
const SCORE_HIGH = 0.85;

/** @hime5 web-vitals-flow.test.metrics.score-nearly-passing */
const SCORE_NEARLY_PASSING = 0.89;

/** @hime5 web-vitals-flow.test.metrics.score-passing */
const SCORE_PASSING = 0.9;

/** @hime5 web-vitals-flow.test.metrics.score-very-high */
const SCORE_VERY_HIGH = 0.95;

/** @hime5 web-vitals-flow.test.metrics.score-perfect */
const SCORE_PERFECT = 1;

/** @hime5 web-vitals-flow.test.metrics.score-truncating */
const SCORE_TRUNCATING = 0.29;

/** @hime5 web-vitals-flow.test.metrics.flow-result */
const FlowResultSchema = Schema.declare(
  (value): value is FlowResult =>
    Predicate.hasProperty(value, "steps") && Array.isArray(value.steps),
);

const summarizeOf = (flows: readonly unknown[]): ReturnType<typeof summarize> => {
  const gaps = Schema.Array(Schema.Struct({ transition: Schema.String, reason: Schema.String }));
  const summarized = Schema.Struct({ result: FlowResultSchema, gaps });
  const decoded = Result.getOrThrow(Schema.decodeUnknownResult(Schema.Array(summarized))(flows));
  return summarize(decoded);
};

const lcpStep = (name: string, value: number, score: number): unknown => ({
  name,
  lhr: {
    gatherMode: "timespan",
    audits: {
      "largest-contentful-paint": { numericValue: value, score },
    },
  },
});

const flowOf = (steps: readonly unknown[], gaps: readonly unknown[] = []): unknown => ({
  result: { name: "flow", steps },
  gaps,
});

test("takes the middle value and score of an odd number of runs", () => {
  const slowest = flowOf([lcpStep("a", LCP_SLOWEST, SCORE_VERY_HIGH)]);
  const fastest = flowOf([lcpStep("a", LCP_FAST, SCORE_HIGH)]);
  const average = flowOf([lcpStep("a", LCP_AVERAGE, SCORE_GOOD)]);

  expect(summarizeOf([slowest, average, fastest])).toStrictEqual({
    table: "a\n  LCP     2000ms   score 0.80",
    findings: [
      {
        rule: "web-vitals-flow/lcp",
        file: "a",
        message: "LCP 2000ms scored 0.80, below the passing score 0.90",
      },
    ],
  });
});

test("averages the middle values and scores of an even number of runs", () => {
  const fastest = flowOf([lcpStep("a", LCP_FAST, SCORE_LOW)]);
  const average = flowOf([lcpStep("a", LCP_AVERAGE, SCORE_PASSING)]);
  const slow = flowOf([lcpStep("a", LCP_SLOW, SCORE_GOOD)]);
  const slowest = flowOf([lcpStep("a", LCP_SLOWEST, SCORE_VERY_HIGH)]);

  expect(summarizeOf([fastest, average, slow, slowest])).toStrictEqual({
    table: "a\n  LCP     2500ms   score 0.85",
    findings: [
      {
        rule: "web-vitals-flow/lcp",
        file: "a",
        message: "LCP 2500ms scored 0.85, below the passing score 0.90",
      },
    ],
  });
});

test("passes a metric whose median score is exactly the passing score", () => {
  const passing = flowOf([lcpStep("a", LCP_FAST, SCORE_PASSING)]);

  expect(summarizeOf([passing])).toStrictEqual({
    table: "a\n  LCP     1000ms   score 0.90",
    findings: [],
  });
});

test("flags a metric whose median score is below the passing score", () => {
  const below = flowOf([lcpStep("a", LCP_FAST, SCORE_NEARLY_PASSING)]);

  expect(summarizeOf([below])).toStrictEqual({
    table: "a\n  LCP     1000ms   score 0.89",
    findings: [
      {
        rule: "web-vitals-flow/lcp",
        file: "a",
        message: "LCP 1000ms scored 0.89, below the passing score 0.90",
      },
    ],
  });
});

test("truncates the median score below the passing score for an even number of runs", () => {
  const nearlyPassing = flowOf([lcpStep("a", LCP_AVERAGE, SCORE_NEARLY_PASSING)]);
  const passing = flowOf([lcpStep("a", LCP_SLOW, SCORE_PASSING)]);

  expect(summarizeOf([nearlyPassing, passing])).toStrictEqual({
    table: "a\n  LCP     2500ms   score 0.89",
    findings: [
      {
        rule: "web-vitals-flow/lcp",
        file: "a",
        message: "LCP 2500ms scored 0.89, below the passing score 0.90",
      },
    ],
  });
});

test("truncates a score to two decimal places without losing a floating point step", () => {
  const below = flowOf([lcpStep("a", LCP_FAST, SCORE_TRUNCATING)]);

  expect(summarizeOf([below])).toStrictEqual({
    table: "a\n  LCP     1000ms   score 0.29",
    findings: [
      {
        rule: "web-vitals-flow/lcp",
        file: "a",
        message: "LCP 1000ms scored 0.29, below the passing score 0.90",
      },
    ],
  });
});

test("does not flag non-core metrics below the passing score", () => {
  const step = {
    name: "input",
    lhr: {
      gatherMode: "timespan",
      audits: {
        "first-contentful-paint": { numericValue: 1000, score: SCORE_LOW },
        "server-response-time": { numericValue: 2000, score: SCORE_LOW },
        "total-blocking-time": { numericValue: 3000, score: SCORE_LOW },
      },
    },
  };

  expect(summarizeOf([flowOf([step])]).findings).toStrictEqual([]);
});

test("flags a core INP metric below the passing score", () => {
  const step = {
    name: "input",
    lhr: {
      gatherMode: "timespan",
      audits: {
        "interaction-to-next-paint": { numericValue: 500, score: SCORE_LOW },
      },
    },
  };

  expect(summarizeOf([flowOf([step])]).findings).toStrictEqual([
    {
      rule: "web-vitals-flow/inp",
      file: "input",
      message: "INP 500ms scored 0.40, below the passing score 0.90",
    },
  ]);
});

test("reports a navigation step that has no value for a loading metric", () => {
  const navigation = {
    result: {
      name: "flow",
      steps: [
        {
          name: "load x",
          lhr: {
            gatherMode: "navigation",
            audits: {
              "largest-contentful-paint": {
                numericValue: LCP_FAST,
                score: SCORE_PERFECT,
              },
            },
          },
        },
      ],
    },
    gaps: [],
  };

  expect(summarizeOf([navigation])).toStrictEqual({
    table: "load x\n  LCP     1000ms   score 1.00",
    findings: [
      {
        rule: "web-vitals-flow/load",
        file: "load x",
        message: "cumulative-layout-shift was not measured: it has no value",
      },
    ],
  });
});

test("reports the reason of a navigation loading metric that Lighthouse could not measure", () => {
  const navigation = {
    result: {
      name: "flow",
      steps: [
        {
          name: "load x",
          lhr: {
            gatherMode: "navigation",
            audits: {
              "largest-contentful-paint": {
                numericValue: LCP_FAST,
                score: SCORE_PERFECT,
              },
              "cumulative-layout-shift": {
                errorMessage: "No layout shift data was collected",
              },
            },
          },
        },
      ],
    },
    gaps: [],
  };

  expect(summarizeOf([navigation])).toStrictEqual({
    table: "load x\n  LCP     1000ms   score 1.00",
    findings: [
      {
        rule: "web-vitals-flow/load",
        file: "load x",
        message: "cumulative-layout-shift was not measured: No layout shift data was collected",
      },
    ],
  });
});

test("keeps one failure that the runs reported with the same message", () => {
  const failedStep = {
    name: "s",
    lhr: {
      gatherMode: "timespan",
      audits: {},
      runtimeError: { code: "ERRORED_DOCUMENT_REQUEST", message: "boom" },
    },
  };
  const first = flowOf([failedStep]);
  const second = flowOf([failedStep]);

  expect(summarizeOf([first, second])).toStrictEqual({
    table: "s",
    findings: [{ rule: "web-vitals-flow/load", file: "s", message: "boom" }],
  });
});

test("groups the links that were not measured by their reason", () => {
  const gaps = [
    { transition: "a -> b", reason: "Not measured: no clickable link" },
    { transition: "a -> b", reason: "Not measured: no clickable link" },
    { transition: "b -> c", reason: "Clicked, but the address did not change" },
  ];
  const measured = flowOf([lcpStep("s", LCP_FAST, SCORE_PERFECT)], gaps);

  expect(summarizeOf([measured])).toStrictEqual({
    table:
      "s\n  LCP     1000ms   score 1.00\nNot measured: no clickable link\n  a -> b\nClicked, but the address did not change\n  b -> c",
    findings: [],
  });
});
