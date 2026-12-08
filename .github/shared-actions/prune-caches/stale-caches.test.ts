import { expect, it } from "vite-plus/test";

import { sameKind, sameRun, staleOf } from "./stale-caches.ts";

/** @hime5 ecosystems.test.stale-caches.newest-run Run id of the latest workflow run in the cache keys. */
const NEWEST = "3000000000";

/** @hime5 ecosystems.test.stale-caches.middle-run Run id of an older run whose cache entries are stale. */
const MIDDLE = "2000000000";

/** @hime5 ecosystems.test.stale-caches.oldest-run Run id of the oldest run in the cache keys. */
const OLDEST = "1000000000";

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
