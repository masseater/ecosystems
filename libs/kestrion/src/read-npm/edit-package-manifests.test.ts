import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import {
  readPackageJson,
  readRawPackageJson,
  updatePackageJson,
  writePackageJson,
} from "./package-json.ts";

type PackageJsonFields = Parameters<typeof writePackageJson>[1];

/** @hime5 kestrion.test.edit-package-manifests.manifest */
const MANIFEST: PackageJsonFields = {
  name: "app",
  type: "module",
  scripts: { build: "vp pack" },
};

/** @hime5 kestrion.test.edit-package-manifests.added */
const ADDED = { test: "vp test run" };

const merged = Effect.fn(function* merged(directory: string) {
  const { scripts } = yield* readPackageJson(directory);
  yield* updatePackageJson(directory, { scripts: { ...scripts, ...ADDED } });
});

const rewritten = Effect.fn(function* rewritten(directory: string) {
  const { name = "", scripts } = yield* readPackageJson(directory);
  yield* writePackageJson(directory, { name, scripts: { ...scripts, ...ADDED } });
});

const replaced = (directory: string): ReturnType<typeof updatePackageJson> =>
  updatePackageJson(directory, { scripts: ADDED });

const afterwards = Effect.fn(function* afterwards(solution: typeof replaced) {
  const fileSystem = yield* FileSystem.FileSystem;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  yield* writePackageJson(directory, MANIFEST);
  yield* solution(directory);
  return yield* readRawPackageJson(directory);
}, Effect.scoped);

layer(nodeServices)("skill task: edit-package-manifests", (it) => {
  it.effect("updatePackageJson with the merged scripts keeps the rest of the file", () =>
    Effect.gen(function* correct() {
      const manifest = yield* afterwards(merged);

      expect(manifest).toStrictEqual({
        ...MANIFEST,
        scripts: { build: "vp pack", ...ADDED },
      });
    }),
  );

  it.effect("writing back what readPackageJson returned drops the fields it does not know", () =>
    Effect.gen(function* wrong() {
      const manifest = yield* afterwards(rewritten);

      expect(manifest).not.toHaveProperty("type");
    }),
  );

  it.effect("updatePackageJson replaces a whole top-level field", () =>
    Effect.gen(function* wrong() {
      const manifest = yield* afterwards(replaced);

      expect(manifest).toStrictEqual({ ...MANIFEST, scripts: ADDED });
    }),
  );
});
