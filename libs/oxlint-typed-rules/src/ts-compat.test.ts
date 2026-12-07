import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str, pipe } from "effect";

import { ts } from "./ts-compat.ts";

/**
 * Part of a bundled source map the test reads: the list of original files that went into the
 * bundle.
 */
const SourceMap = Schema.Struct({ sources: Schema.Array(Schema.String) });

/** Parses the text of a source map file and checks it has the expected sources list. */
const decodeSourceMap = Schema.decodeUnknownEffect(Schema.fromJsonString(SourceMap));

/** Picks the source maps of the packed ES modules out of the dist directory listing. */
const isSourceMap = Str.endsWith(".mjs.map");

/**
 * Recognizes a bundled source that was copied out of the installed typescript package, which the
 * packed plugins must not contain.
 */
const fromTypescriptPackage = Str.includes("/node_modules/typescript/");

/** Recognizes the compatibility layer among the sources the bundles were built from. */
const isCompatLayer = Str.endsWith("src/ts-compat.ts");

/**
 * Every original source file named by the source maps in dist, read from the built output of the
 * package.
 * @hime5 oxlint-typed-rules.test.ts-compat.bundled-sources
 */
const bundledSources = Effect.gen(function* bundledSources() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dist = path.resolve(import.meta.dirname, "../dist");
  const files = yield* fs.readDirectory(dist);
  const paths = pipe(
    files,
    Arr.filter(isSourceMap),
    Arr.map((file) => path.join(dist, file)),
  );
  const maps = yield* Effect.forEach(
    paths,
    (file) => pipe(fs.readFileString(file), Effect.flatMap(decodeSourceMap)),
    { concurrency: "unbounded" },
  );
  return pipe(
    maps,
    Arr.flatMap(({ sources }) => sources),
  );
});

/**
 * Checks that the packed plugins carry the compatibility layer instead of code from the typescript
 * package, and that it still exposes the enum and guard they use.
 * @hime5 oxlint-typed-rules.test.ts-compat.bundles-compat-layer
 */
const bundlesTheCompatLayerForTypescript = Effect.gen(
  function* bundlesTheCompatLayerForTypescript() {
    const sources = yield* bundledSources;
    deepStrictEqual(pipe(sources, Arr.filter(fromTypescriptPackage)), []);
    deepStrictEqual(pipe(sources, Arr.some(isCompatLayer)), true);
    deepStrictEqual(
      [typeof ts.JsxEmit.ReactJSX, typeof ts.isExpressionStatement],
      ["number", "function"],
    );
  },
);

layer(nodeServices)("ts-compat", (it) => {
  it.effect(
    "stands in for typescript in the packed plugins",
    () => bundlesTheCompatLayerForTypescript,
  );
});
