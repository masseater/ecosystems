import { describe, expect, it } from "@effect/vitest";

import { depPathsOf, parseDependencyPath } from "./lockfile.ts";

describe("lockfile", () => {
  it("turns resolved references into dependency paths", () => {
    expect(depPathsOf({ alpha: "1.0.0", beta: "link:../beta" })).toStrictEqual(["alpha@1.0.0"]);
  });

  it("splits a dependency path into name and version", () => {
    const { name, version } = parseDependencyPath("typescript@5.9.3");

    expect({ name, version }).toStrictEqual({ name: "typescript", version: "5.9.3" });
  });
});
