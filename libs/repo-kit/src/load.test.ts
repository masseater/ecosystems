import { availableParallelism } from "node:os";

import { describe, expect, test } from "vite-plus/test";

import { idleCoresBetween, sampleCpu } from "./load.ts";

/** @hime5 repo-kit.test.load.minimum-time */
const MINIMUM_TIME = 0;

/** @hime5 repo-kit.test.load.no-idle-cores */
const NO_IDLE_CORES = 0;

/** @hime5 repo-kit.test.load.idle-before */
const IDLE_BEFORE = 10;

/** @hime5 repo-kit.test.load.total-before */
const TOTAL_BEFORE = 20;

/** @hime5 repo-kit.test.load.idle-after */
const IDLE_AFTER = 15;

/** @hime5 repo-kit.test.load.total-after */
const TOTAL_AFTER = 40;

/** @hime5 repo-kit.test.load.idle-gain */
const IDLE_GAIN = 5;

describe("sampleCpu", () => {
  test("returns finite idle and total times with idle inside total", () => {
    const sample = sampleCpu();

    expect(Number.isFinite(sample.idle)).toBe(true);
    expect(Number.isFinite(sample.total)).toBe(true);
    expect(sample.idle).toBeGreaterThanOrEqual(MINIMUM_TIME);
    expect(sample.total).toBeGreaterThanOrEqual(sample.idle);
    expect(sample.total).toBeGreaterThan(MINIMUM_TIME);
  });
});

describe("idleCoresBetween", () => {
  test("scales the idle share by the available cores", () => {
    const before = { idle: IDLE_BEFORE, total: TOTAL_BEFORE };
    const after = { idle: IDLE_AFTER, total: TOTAL_AFTER };
    const expected = (availableParallelism() * IDLE_GAIN) / (TOTAL_AFTER - TOTAL_BEFORE);

    expect(idleCoresBetween(before, after)).toBe(expected);
  });

  test("returns zero when no time elapsed or time went backwards", () => {
    const before = { idle: IDLE_BEFORE, total: TOTAL_BEFORE };
    const after = { idle: IDLE_AFTER, total: TOTAL_AFTER };

    expect(idleCoresBetween(before, before)).toBe(NO_IDLE_CORES);
    expect(idleCoresBetween(after, before)).toBe(NO_IDLE_CORES);
  });
});
