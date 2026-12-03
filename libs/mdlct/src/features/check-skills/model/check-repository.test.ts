import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, Schema, pipe } from "effect";
import { expect } from "vite-plus/test";

import { checkRepository } from "./check-repository.ts";

const FIXTURES = new URL("../../../../fixtures", import.meta.url).pathname;

const Reported = Schema.Struct({ rule: Schema.String, file: Schema.String, line: Schema.Finite });

const Expected = Reported.pipe(Schema.Array, Schema.fromJsonString);

const reportsExpected = Effect.fn("reportsExpected")(function* reportsExpected(name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.join(FIXTURES, name);
  const text = yield* fs.readFileString(path.join(directory, "expected.json"));
  const expected = yield* Schema.decodeEffect(Expected)(text);
  const findings = yield* checkRepository(directory);
  const reported = pipe(
    findings,
    Arr.map(({ rule, file, line }) => ({ rule, file, line })),
  );

  expect(reported).toStrictEqual(expected);
});

layer(nodeServices)("checkRepository", (it) => {
  it.effect("reports nothing for skills that follow the dialect", () => reportsExpected("valid"));

  it.effect("reports frontmatter outside the dialect", () => reportsExpected("frontmatter"));

  it.effect("reports skill references outside the dialect", () => reportsExpected("references"));

  it.effect("reports misspelled and empty sections", () => reportsExpected("headings"));

  it.effect("reports links that are broken or not pinned", () => reportsExpected("links"));
});
