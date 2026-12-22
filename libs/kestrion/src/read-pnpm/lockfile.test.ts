import { describe, expect, it } from "@effect/vitest";

import { depPathsOf } from "./lockfile.ts";

describe("lockfile", () => {
  it("turns resolved references into dependency paths", () => {
    expect(depPathsOf({ alpha: "1.0.0", beta: "link:../beta" })).toStrictEqual(["alpha@1.0.0"]);
  });
});
