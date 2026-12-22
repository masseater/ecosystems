import { describe, expect, it } from "@effect/vitest";

import { binEntriesOf, repositoryUrl, unscopedNameOf } from "./names.ts";

describe("binEntriesOf", () => {
  it("names a string bin after the unscoped package", () => {
    expect(binEntriesOf({ name: "@scope/tool", bin: "./tool.js" })).toStrictEqual([
      ["tool", "./tool.js"],
    ]);
  });

  it("reads a map of commands", () => {
    expect(binEntriesOf({ bin: { tool: "./tool.js" } })).toStrictEqual([["tool", "./tool.js"]]);
  });

  it("returns nothing without bin", () => {
    expect(binEntriesOf({ name: "a" })).toStrictEqual([]);
  });
});

describe("unscopedNameOf", () => {
  it("drops the scope and keeps an unscoped name", () => {
    expect(unscopedNameOf("@scope/tool")).toBe("tool");
    expect(unscopedNameOf("tool")).toBe("tool");
  });
});

describe("repositoryUrl", () => {
  it("drops what npm adds to a Git URL", () => {
    expect(repositoryUrl("git+https://example.test/a.git")).toBe("https://example.test/a");
  });
});
