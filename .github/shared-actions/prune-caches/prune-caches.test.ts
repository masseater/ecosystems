import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { DateTime } from "effect";
import { array, constantFrom, integer, record } from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import { MAX_BYTES, MAX_REMOVALS, cachesIn, seriesOf, staleOf } from "./prune-caches.ts";
import type { Cache } from "./prune-caches.ts";

/** @hime5 ecosystems.test.prune-caches.main */
const MAIN = "refs/heads/main";

/** @hime5 ecosystems.test.prune-caches.pull */
const PULL = "refs/pull/1/merge";

/** @hime5 ecosystems.test.prune-caches.none */
const NONE = 0;

/** @hime5 ecosystems.test.prune-caches.one */
const ONE = 1;

/** @hime5 ecosystems.test.prune-caches.two */
const TWO = 2;

/** @hime5 ecosystems.test.prune-caches.max-age */
const MAX_AGE = 336;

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

/** @hime5 ecosystems.test.prune-caches.sha */
const SHA = "bf9470f90814cfcb5bb270213d01691ff927dc7b2e9e1451ca0581b3601b6015";

/** @hime5 ecosystems.test.prune-caches.older-sha */
const OLDER_SHA = "e9e6b0e9c6fa4d3d403f1c115d3b386d7d73d45065ee7f85259c7d45795bd49d";

describe("the series of a cache", () => {
  test.each([
    [`pnpm-store-Linux-X64-${SHA}`, "pnpm-store-Linux-X64"],
    [`lockfile-verified-${SHA}`, "lockfile-verified"],
    ["pnpm-metadata-48194645922-1", "pnpm-metadata"],
    ["msch-0-of-4-53121977198-12-verify", "msch-0-of-4-verify"],
    ["msch-51831665283-1-verify-0", "msch-verify-0"],
    ["vite-task-Linux-X64-53121977198-1-verify-3", "vite-task-Linux-X64-verify-3"],
    ["playwright-Linux-X64-1.66.0-webkit-firefox", "playwright-Linux-X64-webkit-firefox"],
    [
      "setup-vp-toolchain-v2-darwin-arm64-native-1.12.0-node-26.15.1-d5685af3618733cc774d52d5",
      "setup-vp-toolchain-darwin-arm64-native-node",
    ],
    [
      "setup-vp-toolchain-v2-win32-x64-native-1.10.0-node-26.15.0-6f483f82a6155b2c58a03acb-pm-pnpm-12.29.0-f5eb34b52f8cf83bc1c95663",
      "setup-vp-toolchain-win32-x64-native-node-pm-pnpm",
    ],
  ])("of %s is %s", (key, series) => {
    expect(seriesOf(key)).toBe(series);
  });
});

describe("the caches of the default branch", () => {
  test("keep the newest records of each shard", () => {
    const removed = removedOf(
      "msch-1-of-4-53121977300-1-shard",
      "msch-0-of-4-53121977300-1-shard",
      "msch-1-of-4-53121977200-2-shard",
      "msch-0-of-4-53121977200-1-shard",
      "msch-0-of-1-53121977100-1-verify",
    );

    expect(removed).toStrictEqual([
      "msch-1-of-4-53121977200-2-shard",
      "msch-0-of-4-53121977200-1-shard",
    ]);
  });

  test("keep the newest entry of a series that nobody has listed", () => {
    const removed = removedOf(
      `some-new-tool-Linux-X64-${SHA}`,
      `some-new-tool-Linux-ARM64-${OLDER_SHA}`,
      `some-new-tool-Linux-X64-${OLDER_SHA}`,
      "browsers-Linux-2.0.0",
      "browsers-Linux-1.9.3",
    );

    expect(removed).toStrictEqual([`some-new-tool-Linux-X64-${OLDER_SHA}`, "browsers-Linux-1.9.3"]);
  });

  test("keep every object that has an entry of its own", () => {
    expect(removedOf(`sccache/b/f/9/${SHA}`, `sccache/e/9/e/${OLDER_SHA}`)).toStrictEqual([]);
  });

  test("keep an entry however long ago it was saved", () => {
    expect(removedFrom([saved(`pnpm-store-Linux-X64-${SHA}`, MAX_AGE)])).toStrictEqual([]);
  });
});

const used = (key: string, age: number, sizeInBytes: number): Cache =>
  saved(key, NONE, { sizeInBytes, lastAccessedAt: at(age) });

describe("the caches of a repository over the limit", () => {
  const half = MAX_BYTES / TWO;

  test("go from the one used longest ago until the rest fits", () => {
    const caches = [
      used("newest", ONE, half),
      used("sccache/a/b/c/oldest", MAX_AGE, ONE),
      used("older", TWO + ONE, ONE),
      used("old", TWO, half),
    ];

    expect(removedFrom(caches)).toStrictEqual(["sccache/a/b/c/oldest", "older"]);
  });

  test("stay when they take exactly the limit", () => {
    expect(removedFrom([used("a", ONE, half), used("b", TWO, half)])).toStrictEqual([]);
  });

  test("stay when the rest fits without the outdated ones", () => {
    const caches = [
      used("sccache/a/b/c/oldest", MAX_AGE, ONE),
      used("current", ONE, half),
      { ...used("pull", ONE, MAX_BYTES), ref: PULL },
    ];

    expect(removedFrom(caches)).toStrictEqual(["pull"]);
  });
});

test("the caches of every other ref go, the largest first and a limited number at once", () => {
  const caches = Array.from({ length: MAX_REMOVALS + ONE }, (_cache, index) =>
    saved(`sccache/${index}`, NONE, { ref: PULL, sizeInBytes: index }),
  );
  const removed = removedFrom([saved("sccache/main", NONE), ...caches]);

  expect(removed).toHaveLength(MAX_REMOVALS);
  expect(removed).not.toContain("sccache/0");
  expect(removed).not.toContain("sccache/main");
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
    { actions_caches: [entry(ONE), entry(TWO)] },
  ];

  expect(cachesIn(pages).map(({ id }) => id)).toStrictEqual([NONE, ONE, TWO]);
});

/** @hime5 ecosystems.test.prune-caches.families */
const FAMILIES = [
  "msch-0-of-2-",
  "msch-1-of-2-",
  "vite-task-Linux-X64-",
  "vpa-tools-Linux-X64-",
  "vpa-tools-macOS-ARM64-",
  "pnpm-metadata-",
  "never-listed-",
  "sccache/",
];

/** @hime5 ecosystems.test.prune-caches.first-run */
const FIRST_RUN = 53_121_977_198;

/** @hime5 ecosystems.test.prune-caches.entry */
interface Entry {
  readonly family: string;
  readonly age: number;
  readonly ref: string;
}

const isKept = ({ family, age, ref }: Entry, index: number, entries: readonly Entry[]): boolean => {
  if (ref !== MAIN) {
    return false;
  }
  if (family === "sccache/") {
    return true;
  }
  return !entries.some(
    (other, position) =>
      other.ref === MAIN &&
      other.family === family &&
      (other.age < age || (other.age === age && position < index)),
  );
};

/** @hime5 ecosystems.test.prune-caches.entry-arb */
const entryArb = record({
  family: constantFrom(...FAMILIES),
  age: integer({ min: NONE, max: MAX_AGE }),
  ref: constantFrom(MAIN, MAIN, MAIN, PULL),
});

oracleProperty({
  id: "prune-caches.keeps-what-a-run-restores",
  owns: [".github/shared-actions/prune-caches/prune-caches.ts#staleOf"],
  law: {
    statement:
      "The default branch keeps the newest entry of each series, whatever its name, and every entry that holds one object. No other ref keeps any.",
    authority: ".github/shared-actions/prune-caches/action.yml",
    limits: "The entries together stay far under the limit of the repository.",
  },
  histories: {
    arbitrary: array(entryArb, { minLength: ONE, maxLength: MAX_ENTRIES }),
    runs: HISTORIES,
    fixedSeeds: [ONE],
  },
  model: (entries) => entries.map((entry, index) => isKept(entry, index, entries)),
  driver: (entries, observe) => {
    const caches = entries.map(({ family, age, ref }, id) =>
      saved(`${family}${FIRST_RUN + id}-1`, age, { ref }),
    );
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
