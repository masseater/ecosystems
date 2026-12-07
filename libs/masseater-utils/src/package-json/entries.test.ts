import { describe, expect, it } from "@effect/vitest";

import { binEntriesOf, exportEntriesOf, importSpecifierOf, targetsIn } from "./entries.ts";

describe("exportEntriesOf", () => {
  it("reads a map of subpaths", () => {
    expect(exportEntriesOf({ ".": "./a.ts", "./b": "./b.ts" })).toStrictEqual([
      [".", "./a.ts"],
      ["./b", "./b.ts"],
    ]);
  });

  it("reads conditions at the root as the root subpath", () => {
    expect(exportEntriesOf({ types: "./a.d.ts" })).toStrictEqual([[".", { types: "./a.d.ts" }]]);
  });

  it("reads a string as the root subpath", () => {
    expect(exportEntriesOf("./a.ts")).toStrictEqual([[".", "./a.ts"]]);
  });
});

describe("targetsIn", () => {
  it("lists every file in nested conditions", () => {
    expect(targetsIn({ types: "./a.d.ts", default: { import: "./a.mjs" } })).toStrictEqual([
      "./a.d.ts",
      "./a.mjs",
    ]);
  });
});

describe("importSpecifierOf", () => {
  it("joins a package name and a subpath", () => {
    expect(importSpecifierOf("pkg", "./sub")).toBe("pkg/sub");
    expect(importSpecifierOf("pkg", ".")).toBe("pkg");
  });
});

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
