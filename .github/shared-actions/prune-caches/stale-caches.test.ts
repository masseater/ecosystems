import { expect, it } from "vite-plus/test";

import { sameKind, sameRun, staleOf } from "./stale-caches.ts";

/**
 * Run id of the latest workflow run in the cache keys.
 * @hime5 ecosystems.test.stale-caches.newest-run
 */
const NEWEST = "3000000000";

/**
 * Run id of an older run whose cache entries are stale.
 * @hime5 ecosystems.test.stale-caches.middle-run
 */
const MIDDLE = "2000000000";

/**
 * Run id of the oldest run in the cache keys.
 * @hime5 ecosystems.test.stale-caches.oldest-run
 */
const OLDEST = "1000000000";

/** Lists which of the given cache keys, newest first, are stale when grouped the given way. */
const staleKeys = (
  keys: readonly string[],
  group: (entry: { readonly key: string }) => string,
): readonly string[] =>
  staleOf(
    keys.map((key) => ({ key })),
    group,
  ).map(({ key }) => key);

it("keeps the newest entry of each job and drops the older runs of that job", () => {
  const stale = staleKeys(
    [
      `msch-${NEWEST}-1-verify-0`,
      `msch-${NEWEST}-1-verify-3`,
      `msch-${MIDDLE}-1-verify-0`,
      `msch-${MIDDLE}-2-verify-3`,
      `msch-${OLDEST}-1-verify-5`,
    ],
    sameRun,
  );

  expect(stale).toStrictEqual([`msch-${MIDDLE}-1-verify-0`, `msch-${MIDDLE}-2-verify-3`]);
});

it("keeps one entry per kind when the key holds a hash", () => {
  const stale = staleKeys(
    ["pnpm-store-x-newest", "pnpm-store-x-middle", "pnpm-store-x-oldest"],
    sameKind,
  );

  expect(stale).toStrictEqual(["pnpm-store-x-middle", "pnpm-store-x-oldest"]);
});
