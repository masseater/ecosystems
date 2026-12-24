import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";

import { publicEntriesOf } from "./entries.ts";

/** @hime5 kestrion.test.entries.blocked */
const BLOCKED = Option.getOrNull(Option.none());

describe("publicEntriesOf", () => {
  it("gives each subpath its specifier and its file", () => {
    expect(
      publicEntriesOf({ name: "@scope/pkg", exports: { ".": "./a.ts", "./b": "./b/index.ts" } }),
    ).toStrictEqual([
      {
        subpath: ".",
        specifier: "@scope/pkg",
        targets: [{ condition: "default", file: "a.ts" }],
      },
      {
        subpath: "./b",
        specifier: "@scope/pkg/b",
        targets: [{ condition: "default", file: "b/index.ts" }],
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
          { condition: "types", file: "a.d.ts" },
          { condition: "import", file: "a.mjs" },
        ],
      },
    ]);
  });
});

describe("the targets of publicEntriesOf", () => {
  it("names a nested target after its innermost condition", () => {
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
          { condition: "types", file: "a.d.mts" },
          { condition: "default", file: "a.mjs" },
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
          { condition: "import", file: "a.mjs" },
          { condition: "default", file: "a.cjs" },
        ],
      },
    ]);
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

  it("has no entry without exports", () => {
    expect(publicEntriesOf({ name: "pkg" })).toStrictEqual([]);
  });
});
