import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, it, layer } from "@effect/vitest";
import { PACKAGE_JSON_FILE } from "@r_masseater/glossary";
import { Effect, FileSystem, Option, Path, String as Str } from "effect";

import {
  decodePackageJson,
  decodeVersionedPackageJson,
  readPackageJson,
  readRawPackageJson,
  updatePackageJson,
  writePackageJson,
} from "./package-json.ts";

/** @hime5 pnpm-files.test.package-json.names */
const NAMES = ["build", "lint", "test"];

/** @hime5 pnpm-files.test.package-json.temp-manifest */
const tempManifest = Effect.gen(function* tempManifest() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  return { root, file: path.join(root, PACKAGE_JSON_FILE) };
});

describe("decodePackageJson", () => {
  it("decodes the fields npm reads", () => {
    expect(decodePackageJson('{"name":"alpha","dependencies":{"beta":"1.0.0"}}')).toStrictEqual(
      Option.some({ name: "alpha", dependencies: { beta: "1.0.0" } }),
    );
  });

  it("reads keywords in one text and a main that is not a path, as npm and Node.js do", () => {
    expect(
      decodePackageJson('{"name":"alpha","keywords":"modules, stdlib","main":false}'),
    ).toStrictEqual(Option.some({ name: "alpha", keywords: ["modules", "stdlib"] }));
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

/** @hime5 pnpm-files.test.package-json.round-trip */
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

/** @hime5 pnpm-files.test.package-json.keeps-indentation */
const keepsIndentation = Effect.gen(function* keepsIndentation() {
  const fileSystem = yield* FileSystem.FileSystem;
  const { root, file } = yield* tempManifest;
  yield* fileSystem.writeFileString(file, '{\n    "name": "alpha"\n}\n');
  yield* updatePackageJson(root, { version: "1.0.0" });
  const text = yield* fileSystem.readFileString(file);

  expect(text).toBe('{\n    "name": "alpha",\n    "version": "1.0.0"\n}\n');
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.package-json.keeps-every-change */
const keepsEveryChange = Effect.gen(function* keepsEveryChange() {
  const { root } = yield* tempManifest;
  yield* writePackageJson(root, { name: "alpha", scripts: {} });
  yield* Effect.forEach(
    NAMES,
    (name) => updatePackageJson(root, ({ scripts }) => ({ scripts: { ...scripts, [name]: name } })),
    { concurrency: "unbounded" },
  );
  const changed = yield* readPackageJson(root);

  expect(changed.scripts).toStrictEqual({ build: "build", lint: "lint", test: "test" });
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.package-json.nested-fields */
const NESTED_FIELDS = {
  bugs: { url: "https://example.test/issues", email: "bugs@example.test", extra: "kept" },
  repository: { type: "git", url: "https://example.test/a" },
  publishConfig: {
    access: "public",
    registry: "https://registry.example",
    exports: { ".": "./a.js" },
  },
  native: { binary: "a", targets: ["x"], executable: true, extra: "kept" },
  peerDependenciesMeta: { beta: { optional: true, injected: true } },
};

/** @hime5 pnpm-files.test.package-json.keeps-unknown-nested-fields */
const keepsUnknownNestedFields = Effect.gen(function* keepsUnknownNestedFields() {
  const { root } = yield* tempManifest;
  yield* writePackageJson(root, { name: "alpha", version: "1.0.0", ...NESTED_FIELDS });
  const current = yield* readPackageJson(root);

  expect({
    bugs: current.bugs,
    publishConfig: current.publishConfig,
  }).toStrictEqual({
    bugs: NESTED_FIELDS.bugs,
    publishConfig: NESTED_FIELDS.publishConfig,
  });

  yield* updatePackageJson(root, ({ repository }) => {
    const publishConfig = { ...NESTED_FIELDS.publishConfig, bin: "./cli.js" };
    if (typeof repository === "object") {
      return {
        publishConfig,
        repository: { ...repository, directory: "libs/a" },
      };
    }
    return { publishConfig };
  });
  const raw = yield* readRawPackageJson(root);

  expect(raw).toStrictEqual({
    name: "alpha",
    version: "1.0.0",
    bugs: NESTED_FIELDS.bugs,
    repository: { ...NESTED_FIELDS.repository, directory: "libs/a" },
    publishConfig: { ...NESTED_FIELDS.publishConfig, bin: "./cli.js" },
    native: NESTED_FIELDS.native,
    peerDependenciesMeta: NESTED_FIELDS.peerDependenciesMeta,
  });
}).pipe(Effect.scoped);

layer(nodeServices)("files", (withFiles) => {
  withFiles.effect("keeps every change made at the same time", () => keepsEveryChange);
  withFiles.effect("writes, updates and reads a package.json", () => roundTrip);
  withFiles.effect("keeps the indentation of the file it updates", () => keepsIndentation);
  withFiles.effect(
    "keeps unknown fields of nested objects it updates",
    () => keepsUnknownNestedFields,
  );
});
