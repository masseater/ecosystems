import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { it, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, Record as Rec } from "effect";
import { expect } from "vite-plus/test";

import {
  findViteConfigFile,
  resolvedViteConfig,
  resolvedViteConfigEffect,
  resolvedViteConfigIn,
} from "./resolved-vite-config.ts";

/** @hime5 node-repo.test.resolved-vite-config.config */
const CONFIG = new URL("../vite.config.ts", import.meta.url).pathname;

const tempDirWith = Effect.fn("tempDirWith")(function* tempDirWith(
  files: Readonly<Record<string, string>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "node-repo-vite-" });
  yield* Effect.forEach(
    Rec.toEntries(files),
    ([name, text]) => fs.writeFileString(path.join(root, name), text),
    { concurrency: 1, discard: true },
  );
  return root;
});

const hasCachedKey = (key: string): boolean =>
  Option.exists(Option.fromUndefinedOr(globalThis.masseaterResolvedViteConfigs), (cache) =>
    cache.has(key),
  );

it.effect("resolves a vite.config.ts once and hands every caller the same result", () =>
  Effect.gen(function* resolvesOnce() {
    const first = yield* Effect.promise(() => resolvedViteConfig(CONFIG));
    const second = yield* Effect.promise(() => resolvedViteConfig(CONFIG));

    expect(second).toBe(first);
  }),
);

/** @hime5 node-repo.test.resolved-vite-config.discovers-precedence */
const discoversByPrecedence = Effect.gen(function* discoversByPrecedence() {
  const path = yield* Path.Path;
  const mjsRoot = yield* tempDirWith({ "vite.config.mjs": "export default {};\n" });
  const bothRoot = yield* tempDirWith({
    "vite.config.js": "export default {};\n",
    "vite.config.ts": "export default {};\n",
  });
  const mjs = yield* findViteConfigFile(mjsRoot);
  const preferred = yield* findViteConfigFile(bothRoot);

  expect(mjs).toStrictEqual(Option.some(path.join(mjsRoot, "vite.config.mjs")));
  expect(preferred).toStrictEqual(Option.some(path.join(bothRoot, "vite.config.ts")));
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.resolved-vite-config.returns-none-when-missing */
const findsNoneWhenMissing = Effect.gen(function* findsNoneWhenMissing() {
  const emptyRoot = yield* tempDirWith({});
  const found = yield* findViteConfigFile(emptyRoot);

  expect(Option.isNone(found)).toBe(true);
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.resolved-vite-config.shares-cache */
const sharesCacheAcrossCallers = Effect.gen(function* sharesCacheAcrossCallers() {
  const path = yield* Path.Path;
  const root = yield* tempDirWith({ "vite.config.ts": 'export default { base: "/first/" };\n' });
  const file = path.join(root, "vite.config.ts");
  const viaIn = yield* resolvedViteConfigIn(root).pipe(Effect.map(Option.getOrThrow));
  const viaEffect = yield* resolvedViteConfigEffect(file);
  const viaPromise = yield* Effect.promise(() => resolvedViteConfig(file));

  expect(viaIn).toBe(viaEffect);
  expect(viaPromise).toBe(viaEffect);
  expect(viaIn.base).toBe("/first/");
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.resolved-vite-config.invalidates-on-text-change */
const invalidatesOnTextChange = Effect.gen(function* invalidatesOnTextChange() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirWith({ "vite.config.ts": 'export default { base: "/first/" };\n' });
  const first = yield* resolvedViteConfigIn(root).pipe(Effect.map(Option.getOrThrow));
  yield* fs.writeFileString(
    path.join(root, "vite.config.ts"),
    'export default { base: "/second/" };\n',
  );
  const updated = yield* resolvedViteConfigIn(root).pipe(Effect.map(Option.getOrThrow));

  expect(updated).not.toBe(first);
  expect(updated.base).toBe("/second/");
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.resolved-vite-config.returns-none-without-file */
const returnsNoneWithoutFile = Effect.gen(function* returnsNoneWithoutFile() {
  const root = yield* tempDirWith({});
  const resolved = yield* resolvedViteConfigIn(root);

  expect(Option.isNone(resolved)).toBe(true);
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.resolved-vite-config.evicts-broken-entry */
const failsAndEvictsOnBrokenConfig = Effect.gen(function* failsAndEvictsOnBrokenConfig() {
  const path = yield* Path.Path;
  const brokenText = "export default {;\n";
  const root = yield* tempDirWith({ "vite.config.ts": brokenText });
  const file = path.join(root, "vite.config.ts");
  const error = yield* Effect.flip(resolvedViteConfigIn(root));

  expect(error.file).toBe(file);
  expect(hasCachedKey(`${file}\0${brokenText}`)).toBe(false);
}).pipe(Effect.scoped);

layer(nodeServices)("resolvedViteConfigIn", (suite) => {
  suite.effect(
    "discovers vite config files by CONFIG_FILES precedence",
    () => discoversByPrecedence,
  );

  suite.effect(
    "returns Option.none from findViteConfigFile when missing",
    () => findsNoneWhenMissing,
  );

  suite.effect(
    "shares cached resolutions across Effect and Promise callers",
    () => sharesCacheAcrossCallers,
  );

  suite.effect(
    "invalidates cached resolution when vite.config text changes",
    () => invalidatesOnTextChange,
  );

  suite.effect("returns Option.none when no vite config file exists", () => returnsNoneWithoutFile);

  suite.effect(
    "fails in the typed error channel and evicts the cache entry when config loading fails",
    () => failsAndEvictsOnBrokenConfig,
  );
});
