import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";

import { publicEntriesOf } from "./entries.ts";

/** @hime5 pnpm-files.test.entries.blocked */
const BLOCKED = Option.getOrNull(Option.none());

describe("publicEntriesOf", () => {
  it("gives each subpath its specifier and its file", () => {
    expect(
      publicEntriesOf({ name: "@scope/pkg", exports: { ".": "./a.ts", "./b": "./b/index.ts" } }),
    ).toStrictEqual([
      {
        subpath: ".",
        specifier: "@scope/pkg",
        targets: [{ condition: "default", conditions: [], file: "a.ts" }],
      },
      {
        subpath: "./b",
        specifier: "@scope/pkg/b",
        targets: [{ condition: "default", conditions: [], file: "b/index.ts" }],
      },
    ]);
  });

  it("reads conditions at the root as the root subpath", () => {
    expect(
      publicEntriesOf({ name: "pkg", exports: { types: "./a.d.ts", import: "./a.mjs" } }),
    ).toStrictEqual([
      {
        subpath: ".",
        specifier: "pkg",
        targets: [
          { condition: "types", conditions: ["types"], file: "a.d.ts" },
          { condition: "import", conditions: ["import"], file: "a.mjs" },
        ],
      },
    ]);
  });
});

describe("the targets of publicEntriesOf", () => {
  it("names a nested target after its innermost condition and lists the outer ones", () => {
    expect(
      publicEntriesOf({
        name: "pkg",
        exports: { ".": { import: { types: "./a.d.mts", default: "./a.mjs" } } },
      }),
    ).toStrictEqual([
      {
        subpath: ".",
        specifier: "pkg",
        targets: [
          { condition: "types", conditions: ["import", "types"], file: "a.d.mts" },
          { condition: "default", conditions: ["import", "default"], file: "a.mjs" },
        ],
      },
    ]);
  });

  it("reads every file of a list of fallbacks", () => {
    expect(
      publicEntriesOf({ name: "pkg", exports: { ".": [{ import: "./a.mjs" }, "./a.cjs"] } }),
    ).toStrictEqual([
      {
        subpath: ".",
        specifier: "pkg",
        targets: [
          { condition: "import", conditions: ["import"], file: "a.mjs" },
          { condition: "default", conditions: [], file: "a.cjs" },
        ],
      },
    ]);
  });
});

describe("publicEntriesOf without exports", () => {
  it("reads main and types as the root subpath", () => {
    expect(publicEntriesOf({ name: "pkg", main: "./lib/a.js", types: "lib/a.d.ts" })).toStrictEqual(
      [
        {
          subpath: ".",
          specifier: "pkg",
          targets: [
            { condition: "types", conditions: ["types"], file: "lib/a.d.ts" },
            { condition: "default", conditions: ["default"], file: "lib/a.js" },
          ],
        },
      ],
    );
  });
});

describe("the entries that publicEntriesOf leaves out", () => {
  it("leaves out patterns, blocked subpaths and the manifest itself", () => {
    expect(
      publicEntriesOf({
        name: "pkg",
        exports: {
          "./icons/*": "./icons/*.svg",
          "./inner": BLOCKED,
          "./package.json": "./package.json",
        },
      }),
    ).toStrictEqual([]);
  });

  it("has no entry without exports, main and types", () => {
    expect(publicEntriesOf({ name: "pkg" })).toStrictEqual([]);
  });
});
