import { describe, expect, it } from "@effect/vitest";
import { DEPENDENCY_SECTIONS } from "@r_masseater/glossary";

import { namesIn, optionalPeerNames, runtimeDependencyNames } from "./dependencies.ts";

/** @hime5 pnpm-files.test.dependencies.manifest */
const manifest = {
  dependencies: { alpha: "1.0.0" },
  devDependencies: { beta: "1.0.0" },
  peerDependencies: { gamma: "1.0.0", alpha: "1.0.0" },
  optionalDependencies: { delta: "1.0.0" },
  peerDependenciesMeta: { gamma: { optional: true }, alpha: { optional: false } },
};

describe("dependencies", () => {
  it("lists the names of every section once", () => {
    expect(namesIn(manifest, DEPENDENCY_SECTIONS)).toStrictEqual([
      "alpha",
      "beta",
      "delta",
      "gamma",
    ]);
  });

  it("leaves out devDependencies from the runtime names", () => {
    expect(runtimeDependencyNames(manifest)).toStrictEqual(["alpha", "gamma", "delta"]);
  });

  it("lists only the peers marked optional", () => {
    expect(optionalPeerNames(manifest)).toStrictEqual(["gamma"]);
  });
});
