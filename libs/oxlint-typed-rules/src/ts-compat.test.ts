import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str, pipe } from "effect";

import { ts } from "./ts-compat.ts";

const SourceMap = Schema.Struct({ sources: Schema.Array(Schema.String) });

const decodeSourceMap = Schema.decodeUnknownEffect(Schema.fromJsonString(SourceMap));

const isSourceMap = Str.endsWith(".mjs.map");

const fromTypescriptPackage = Str.includes("/node_modules/typescript/");

const isCompatLayer = Str.endsWith("src/ts-compat.ts");

/** @hime5 oxlint-typed-rules.test.ts-compat.bundled-sources Every original source file named by the source maps in dist, read from the built output of the package. */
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

/** @hime5 oxlint-typed-rules.test.ts-compat.bundles-compat-layer Checks that the packed plugins carry the compatibility layer instead of code from the typescript package, and that it still exposes the enum and guard they use. */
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
