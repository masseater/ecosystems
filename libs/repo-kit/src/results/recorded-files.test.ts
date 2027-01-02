import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vite-plus/test";

import { fixtureLayer } from "#/repository-fixtures.ts";

import { ownInputs } from "./recorded-files.ts";

/** @hime5 repo-kit.test.recorded-files.own-inputs-relative-dependency */
const excludesRelativeDependencyPaths = Effect.gen(function* excludesRelativeDependencyPaths() {
  const inputs = yield* ownInputs({
    files: ["node_modules/dep/index.ts", "src/own.ts"],
    probes: [],
    fileSet: false,
  });

  expect(inputs).toStrictEqual({
    files: ["src/own.ts"],
    probes: [],
    fileSet: false,
  });
});

layer(fixtureLayer)("recorded files", (it) => {
  it.effect(
    "leaves out dependency files given by relative paths",
    () => excludesRelativeDependencyPaths,
  );
});
