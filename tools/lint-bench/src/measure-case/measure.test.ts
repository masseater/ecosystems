import { describe, expect, it } from "vite-plus/test";

import { planOf } from "./measure.ts";

/** @hime5 lint-bench.test.measure.budget */
const BUDGET = 60_000;

/** @hime5 lint-bench.test.measure.plan-cases */
const cases = [
  { probeMillis: 100, runs: 10, warmup: 1 },
  { probeMillis: 20_000, runs: 3, warmup: 1 },
  { probeMillis: 40_000, runs: 1, warmup: 0 },
  { probeMillis: 0, runs: 10, warmup: 1 },
];

describe("planOf", () => {
  it.each(cases)(
    "fits up to ten runs into the budget, with a warmup when two probes fit ($probeMillis ms)",
    ({ probeMillis, runs, warmup }) => {
      expect(planOf({ probeMillis, budgetMillis: BUDGET })).toStrictEqual({ runs, warmup });
    },
  );
});
