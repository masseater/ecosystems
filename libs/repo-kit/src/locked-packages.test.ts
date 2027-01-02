import { layer } from "@effect/vitest";
import { Effect, Option } from "effect";
import { expect } from "vite-plus/test";

import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import { lockedPackages } from "./locked-packages.ts";

/** @hime5 repo-kit.test.locked-packages.lockfile-text */
const LOCKFILE_TEXT = "lockfileVersion: '9.0'\n";

/** @hime5 repo-kit.test.locked-packages.lockfile-digest */
const LOCKFILE_DIGEST = "f0bcde463fa201480015b9caa7db2017d3c1b6ca9c7e133df955038c54333d48";

/** @hime5 repo-kit.test.locked-packages.hashes-both-lockfiles */
const hashesBothLockfiles = Effect.gen(function* hashesBothLockfiles() {
  const root = yield* directoryWith({
    "pnpm-lock.yaml": LOCKFILE_TEXT,
    "node_modules/.pnpm/lock.yaml": LOCKFILE_TEXT,
  });
  const result = yield* lockedPackages(root);

  expect(result).toStrictEqual(Option.some(`${LOCKFILE_DIGEST}\n${LOCKFILE_DIGEST}`));
});

/** @hime5 repo-kit.test.locked-packages.handles-missing-lockfiles */
const handlesMissingLockfiles = Effect.gen(function* handlesMissingLockfiles() {
  const withoutInstalled = yield* directoryWith({ "pnpm-lock.yaml": LOCKFILE_TEXT });
  const withoutWanted = yield* directoryWith({
    "node_modules/.pnpm/lock.yaml": LOCKFILE_TEXT,
  });
  const installedOnly = yield* lockedPackages(withoutInstalled);
  const wantedOnly = yield* lockedPackages(withoutWanted);

  expect({ installedOnly, wantedOnly }).toStrictEqual({
    installedOnly: Option.some(`${LOCKFILE_DIGEST}\n`),
    wantedOnly: Option.none(),
  });
});

layer(fixtureLayer)("locked packages", (it) => {
  it.effect("hashes the wanted and installed lockfiles together", () => hashesBothLockfiles);

  it.effect("ignores the installed lockfile without the wanted one", () => handlesMissingLockfiles);
});
