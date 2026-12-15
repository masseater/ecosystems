import { expect, it } from "vite-plus/test";

import { sameKind, sameRun, staleOf } from "./prune-caches.ts";

/** @hime5 ecosystems.test.prune-caches.newest-run */
const NEWEST = "3000000000";

/** @hime5 ecosystems.test.prune-caches.middle-run */
const MIDDLE = "2000000000";

/** @hime5 ecosystems.test.prune-caches.oldest-run */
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
    sameRun("msch-"),
  );

  expect(stale).toStrictEqual([`msch-${MIDDLE}-1-verify-0`, `msch-${MIDDLE}-2-verify-3`]);
});

it("keeps one entry per kind when the key holds a hash", () => {
  const stale = staleKeys(
    ["pnpm-store-x-newest", "pnpm-store-x-middle", "pnpm-store-x-oldest"],
    sameKind("pnpm-store-"),
  );

  expect(stale).toStrictEqual(["pnpm-store-x-middle", "pnpm-store-x-oldest"]);
});
