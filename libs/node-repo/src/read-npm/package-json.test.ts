import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, it, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, String as Str } from "effect";

import {
  decodePackageJson,
  decodeVersionedPackageJson,
  readPackageJson,
  updatePackageJson,
  writePackageJson,
} from "./package-json.ts";

/** @hime5 node-repo.test.package-json.manifest */
const MANIFEST = "package.json";

/** @hime5 node-repo.test.package-json.temp-manifest */
const tempManifest = Effect.gen(function* tempManifest() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  return { root, file: path.join(root, MANIFEST) };
});

describe("decodePackageJson", () => {
  it("decodes the fields npm reads", () => {
    expect(decodePackageJson('{"name":"alpha","dependencies":{"beta":"1.0.0"}}')).toStrictEqual(
      Option.some({ name: "alpha", dependencies: { beta: "1.0.0" } }),
    );
  });

  it("returns none for text that is not JSON", () => {
    expect(Option.isNone(decodePackageJson("{"))).toBe(true);
  });
});

describe("decodeVersionedPackageJson", () => {
  it("returns none without a version", () => {
    expect(Option.isNone(decodeVersionedPackageJson('{"name":"alpha"}'))).toBe(true);
  });
});

/** @hime5 node-repo.test.package-json.round-trip */
const roundTrip = Effect.gen(function* roundTrip() {
  const fileSystem = yield* FileSystem.FileSystem;
  const { root, file } = yield* tempManifest;
  yield* writePackageJson(root, { name: "alpha", version: "1.0.0" });
  yield* updatePackageJson(root, { optionalDependencies: { beta: "1.0.0" } });
  const manifest = yield* readPackageJson(root);
  const text = yield* fileSystem.readFileString(file);

  expect(manifest.optionalDependencies).toStrictEqual({ beta: "1.0.0" });
  expect(Str.endsWith("}\n")(text)).toBe(true);
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.package-json.keeps-indentation */
const keepsIndentation = Effect.gen(function* keepsIndentation() {
  const fileSystem = yield* FileSystem.FileSystem;
  const { root, file } = yield* tempManifest;
  yield* fileSystem.writeFileString(file, '{\n    "name": "alpha"\n}\n');
  yield* updatePackageJson(root, { version: "1.0.0" });
  const text = yield* fileSystem.readFileString(file);

  expect(text).toBe('{\n    "name": "alpha",\n    "version": "1.0.0"\n}\n');
}).pipe(Effect.scoped);

layer(nodeServices)("files", (withFiles) => {
  withFiles.effect("writes, updates and reads a package.json", () => roundTrip);
  withFiles.effect("keeps the indentation of the file it updates", () => keepsIndentation);
});
