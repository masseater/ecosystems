import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { DateTime } from "effect";
import { array, constantFrom, integer, record } from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import { MAX_REMOVALS, cachesIn, staleOf } from "./prune-caches.ts";
import type { Cache } from "./prune-caches.ts";

/** @hime5 ecosystems.test.prune-caches.main */
const MAIN = "refs/heads/main";

/** @hime5 ecosystems.test.prune-caches.pull */
const PULL = "refs/pull/1/merge";

/** @hime5 ecosystems.test.prune-caches.none */
const NONE = 0;

/** @hime5 ecosystems.test.prune-caches.one */
const ONE = 1;

/** @hime5 ecosystems.test.prune-caches.week */
const WEEK = 168;

/** @hime5 ecosystems.test.prune-caches.long-ago */
const LONG_AGO = 5000;

/** @hime5 ecosystems.test.prune-caches.histories */
const HISTORIES = 200;

/** @hime5 ecosystems.test.prune-caches.max-entries */
const MAX_ENTRIES = 30;

/** @hime5 ecosystems.test.prune-caches.now */
const NOW = DateTime.makeUnsafe("2026-12-25T09:30:00Z");

const at = (age: number): string => NOW.pipe(DateTime.subtract({ hours: age }), DateTime.formatIso);

const saved = (key: string, age: number, given: Partial<Cache> = {}): Cache => ({
  id: ONE,
  key,
  ref: MAIN,
  sizeInBytes: ONE,
  createdAt: at(age),
  lastAccessedAt: at(NONE),
  ...given,
});

const removedFrom = (caches: readonly Cache[]): readonly string[] =>
  staleOf(caches, MAIN).map(({ key }) => key);

const removedOf = (...newestFirst: readonly string[]): readonly string[] =>
  removedFrom(newestFirst.map((key, index) => saved(key, index)));

describe("the caches of the default branch", () => {
  test("keep the newest records of each shard", () => {
    const removed = removedOf(
      "msch-1-of-4-300-1-shard",
      "msch-0-of-4-300-1-shard",
      "msch-1-of-4-200-2-shard",
      "msch-0-of-4-200-1-shard",
      "msch-0-of-1-100-1-verify",
    );

    expect(removed).toStrictEqual(["msch-1-of-4-200-2-shard", "msch-0-of-4-200-1-shard"]);
  });

  test("keep one entry of the records saved before each shard had its own", () => {
    expect(removedOf("msch-300-1-shard-0", "msch-300-1-shard-3")).toStrictEqual([
      "msch-300-1-shard-3",
    ]);
  });

  test("keep the newest entry of each platform when the key holds a hash", () => {
    const removed = removedOf(
      "vpa-tools-macOS-ARM64-b",
      "vpa-tools-Linux-X64-b",
      "vpa-tools-Linux-X64-a",
    );

    expect(removed).toStrictEqual(["vpa-tools-Linux-X64-a"]);
  });

  test("lose the task cache that no run has saved again for a week", () => {
    const taskCache = "vite-task-Linux-X64-100-1-verify-0";

    expect(removedFrom([saved(taskCache, WEEK + ONE)])).toStrictEqual([taskCache]);
    expect(removedFrom([saved(taskCache, WEEK)])).toStrictEqual([]);
  });

  test("keep an old entry that is saved only when its content changes", () => {
    const keys = ["pnpm-store-Linux-X64-a", "pnpm-metadata-100-1", "verify-durations-100-1"];

    expect(removedFrom(keys.map((key) => saved(key, LONG_AGO)))).toStrictEqual([]);
  });
});

test("the caches of every other ref go, the largest first and a limited number at once", () => {
  const caches = Array.from({ length: MAX_REMOVALS + ONE }, (_cache, index) =>
    saved(`sccache-${index}`, NONE, { ref: PULL, sizeInBytes: index }),
  );
  const removed = removedFrom([saved("sccache-main", NONE), ...caches]);

  expect(removed).toHaveLength(MAX_REMOVALS);
  expect(removed).not.toContain("sccache-0");
  expect(removed).not.toContain("sccache-main");
});

test("reads every page, and an entry that moved to the next page once", () => {
  const entry = (id: number): unknown => ({
    id,
    key: `msch-${id}`,
    ref: MAIN,
    size_in_bytes: ONE,
    created_at: at(NONE),
    last_accessed_at: at(NONE),
  });
  const pages = [
    { actions_caches: [entry(NONE), entry(ONE)] },
    { actions_caches: [entry(ONE), entry(WEEK)] },
  ];

  expect(cachesIn(pages).map(({ id }) => id)).toStrictEqual([NONE, ONE, WEEK]);
});

/** @hime5 ecosystems.test.prune-caches.families */
const FAMILIES = [
  "msch-0-of-2-",
  "msch-1-of-2-",
  "msch-9-1-shard-",
  "vite-task-Linux-X64-",
  "vpa-tools-Linux-X64-",
  "vpa-tools-macOS-ARM64-",
  "pnpm-metadata-",
  "vite-plus-",
  "sccache-",
];

/** @hime5 ecosystems.test.prune-caches.entry */
interface Entry {
  readonly family: string;
  readonly age: number;
  readonly ref: string;
}

const isKept = ({ family, age, ref }: Entry, index: number, entries: readonly Entry[]): boolean => {
  if (ref !== MAIN || family === "vite-plus-") {
    return false;
  }
  if (family === "sccache-") {
    return true;
  }
  const newer = entries.some(
    (other, position) =>
      other.ref === MAIN &&
      other.family === family &&
      (other.age < age || (other.age === age && position < index)),
  );
  const savedByEveryRun = family.startsWith("msch-") || family.startsWith("vite-task-");
  return !newer && (!savedByEveryRun || age <= WEEK);
};

/** @hime5 ecosystems.test.prune-caches.entry-arb */
const entryArb = record({
  family: constantFrom(...FAMILIES),
  age: integer({ min: NONE, max: WEEK + WEEK }),
  ref: constantFrom(MAIN, MAIN, MAIN, PULL),
});

oracleProperty({
  id: "prune-caches.keeps-what-a-run-restores",
  owns: [".github/shared-actions/prune-caches/prune-caches.ts#staleOf"],
  law: {
    statement:
      "The default branch keeps the newest entry of each shard, platform or kind, unless every run saves the kind and none has for a week, and every entry of a kind that the action does not know. No other ref keeps any.",
    authority: ".github/shared-actions/prune-caches/action.yml",
    limits: "The clock is the latest use of any entry, which the job that prunes has just made.",
  },
  histories: {
    arbitrary: array(entryArb, { minLength: ONE, maxLength: MAX_ENTRIES }),
    runs: HISTORIES,
    fixedSeeds: [ONE],
  },
  model: (entries) => entries.map((entry, index) => isKept(entry, index, entries)),
  driver: (entries, observe) => {
    const caches = entries.map(({ family, age, ref }, id) => saved(`${family}${id}`, age, { ref }));
    const stale = new Set(staleOf(caches, MAIN));
    const kept = caches.map((cache) => !stale.has(cache));
    observe("kept", kept);
  },
  check: (_entries, observations, expected) => {
    const [kept = { value: "no observation" }] = observations;
    return (
      differs("kept", "only what a later run can restore is kept", kept.value, expected) ?? pass
    );
  },
});
